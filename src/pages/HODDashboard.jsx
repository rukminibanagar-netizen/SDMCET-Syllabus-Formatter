import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { API_URL } from '../api';
import { UG_DEPARTMENTS, PG_DEPARTMENTS, TEACHING_DEPARTMENTS, getAnyDepartmentById } from '../data/departments';
import { SCHEMES, SEMESTER_COUNT } from '../data/schemes';
import SyllabusDocument from '../components/SyllabusDocument';
import MergedSyllabusBook from '../components/MergedSyllabusBook';
import { doDepartmentsMatch } from '../utils/deptHelper';
import {
  BookOpen, CheckCircle, XCircle, Clock, Send,
  FileText, Layers, AlertCircle, Eye, Check, X,
  RefreshCw, ChevronRight, BookmarkCheck, Award,
  Users, UserCheck, Mail, GraduationCap, Download, Lock, Printer,
  Plus, Trash2, ClipboardList, Search
} from 'lucide-react';

const DEFAULT_COLLEGE_VISION =
  'To facilitate the development of individuals through excellence in technical education and research to meet the growing needs of society and the industry.';

const DEFAULT_COLLEGE_MISSION =
  'To provide quality technical education, promote ethical values, research capabilities, and develop competent professionals who can contribute positively to global technological advancements.';

// Year to Semesters mapping
const YEAR_SEMESTER_MAP = {
  1: [1, 2],
  2: [3, 4],
  3: [5, 6],
  4: [7, 8],
};

const SEMESTER_YEAR_MAP = {
  1: 1, 2: 1,
  3: 2, 4: 2,
  5: 3, 6: 3,
  7: 4, 8: 4,
};

// Helper to determine if a dept id is PG
const isPgDept = (id) => String(id).startsWith('pg-') || PG_DEPARTMENTS.some((p) => p.id === id);

const isTeachingDeptId = (id) => TEACHING_DEPARTMENTS.some((t) => t.id === id);

const findDeptByValue = (deptValue) => {
  if (!deptValue) return null;
  const exact = getAnyDepartmentById(deptValue);
  if (exact) return exact;
  const lower = String(deptValue).trim().toLowerCase();
  if (lower === 'humanities') return TEACHING_DEPARTMENTS.find((t) => t.id === 'hum') || null;
  if (lower === 'pey') return TEACHING_DEPARTMENTS.find((t) => t.id === 'pey') || null;
  const ugPg = [...UG_DEPARTMENTS, ...PG_DEPARTMENTS];
  return (
    ugPg.find(
      (d) =>
        doDepartmentsMatch(deptValue, d.id) ||
        doDepartmentsMatch(deptValue, d.name) ||
        doDepartmentsMatch(deptValue, d.code)
    ) || null
  );
};

export default function HODDashboard() {
  const { user } = useAuth();
  const token = localStorage.getItem('token');

  const [category, setCategory] = useState('ug');

  // Selected department state (defaults to user's registered department)
  const [selectedDeptId, setSelectedDeptId] = useState(() => {
    const matched = findDeptByValue(user?.department);
    return matched ? matched.id : UG_DEPARTMENTS[0].id;
  });

  // Keep selectedDeptId and category synced whenever the user object is fetched or updated
  useEffect(() => {
    if (user?.department) {
      const matched = findDeptByValue(user.department);
      if (matched) {
        setSelectedDeptId(matched.id);
        setCategory(isTeachingDeptId(matched.id) ? 'ug' : isPgDept(matched.id) ? 'pg' : 'ug');
      }
    }
  }, [user?.department]);

  const userDeptMatched = findDeptByValue(user?.department);
  const availableDepts = category === 'pg' ? PG_DEPARTMENTS : UG_DEPARTMENTS;
  const teachingMatch = TEACHING_DEPARTMENTS.find((t) => t.id === selectedDeptId);
  const isTeachingHod = Boolean(teachingMatch);
  const rawDept = teachingMatch || availableDepts.find((d) => d.id === selectedDeptId) || availableDepts[0];
  const myDept = rawDept
    ? { ...rawDept, degree: rawDept.degree || (category === 'pg' ? 'M.Tech' : 'B.E.') }
    : availableDepts[0];

  const isMyDepartment =
    user?.role === 'admin' ||
    (userDeptMatched
      ? userDeptMatched.id === myDept.id
      : doDepartmentsMatch(user?.department, myDept.id) ||
        doDepartmentsMatch(user?.department, myDept.name) ||
        doDepartmentsMatch(user?.department, myDept.code));

  const handleDepartmentChange = (newDeptId) => {
    setSelectedDeptId(newDeptId);
    setCategory(isPgDept(newDeptId) ? 'pg' : 'ug');
    // If the HOD navigates to another department while on faculty approvals or assign subjects, switch to submissions
    const isTargetMine = userDeptMatched
      ? userDeptMatched.id === newDeptId
      : doDepartmentsMatch(user?.department, newDeptId);
    if ((activeTab === 'faculty' || activeTab === 'assign') && !isTargetMine) {
      setActiveTab('submissions');
    }
  };

  const handleFacultyTabClick = () => {
    setActiveTab('faculty');
    // Always focus the view on the HOD's own department when viewing faculty approvals
    if (user?.department) {
      const matched = findDeptByValue(user.department);
      if (matched && matched.id !== selectedDeptId) {
        setSelectedDeptId(matched.id);
        setCategory(isTeachingDeptId(matched.id) ? 'ug' : isPgDept(matched.id) ? 'pg' : 'ug');
      }
    }
  };

  const handleAssignTabClick = () => {
    setError('');
    setActiveTab('assign');
    if (user?.department) {
      const matched = findDeptByValue(user.department);
      if (matched && matched.id !== selectedDeptId) {
        setSelectedDeptId(matched.id);
        setCategory(isTeachingDeptId(matched.id) ? 'ug' : isPgDept(matched.id) ? 'pg' : 'ug');
      }
    }
    loadAssignments();
  };

  const [selectedYear, setSelectedYear] = useState(3);
  const [selectedSem, setSelectedSem] = useState('all');
  const [selectedScheme, setSelectedScheme] = useState(SCHEMES[0]?.id || '2022');
  const [activeTab, setActiveTab] = useState('submissions'); // 'submissions' | 'precontent' | 'merged' | 'faculty' | 'assign'
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  // Course review modal state
  const [reviewModalCourse, setReviewModalCourse] = useState(null);
  const [remarks, setRemarks] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  // Faculty management state
  const [pendingFaculty, setPendingFaculty] = useState([]);
  const [approvedFaculty, setApprovedFaculty] = useState([]);
  const [facultyActionLoadingId, setFacultyActionLoadingId] = useState(null);

  // Subject assignment tab state (isolated from existing tabs)
  const [assignments, setAssignments] = useState([]);
  const [assignmentsLoading, setAssignmentsLoading] = useState(false);
  const [assignCategory, setAssignCategory] = useState('ug');
  const [assignSemester, setAssignSemester] = useState(5);
  const [assignSchemeId, setAssignSchemeId] = useState(SCHEMES[0]?.id || '2022');
  const [assignFacultyId, setAssignFacultyId] = useState('');
  const [assignCourseRows, setAssignCourseRows] = useState([
    { courseCode: '', courseTitle: '', ltp: '', credits: '' },
  ]);
  const [assignSubmitting, setAssignSubmitting] = useState(false);
  const [assignResult, setAssignResult] = useState(null);
  const [assignError, setAssignError] = useState('');
  const [filterAssignSem, setFilterAssignSem] = useState('all');
  const [filterAssignScheme, setFilterAssignScheme] = useState('all');
  const [filterAssignSearch, setFilterAssignSearch] = useState('');
  const [reassignModalAssignment, setReassignModalAssignment] = useState(null);
  const [reassignFacultyId, setReassignFacultyId] = useState('');
  const [reassignSubmitting, setReassignSubmitting] = useState(false);
  const [reassignError, setReassignError] = useState('');
  const [removeLoadingId, setRemoveLoadingId] = useState(null);

  // Cross-department faculty assignment state (Phase 2)
  const [includeOtherFaculty, setIncludeOtherFaculty] = useState(false);
  const [reassignIncludeOther, setReassignIncludeOther] = useState(false);
  const [allApprovedFaculty, setAllApprovedFaculty] = useState([]);
  const [loadingAllFaculty, setLoadingAllFaculty] = useState(false);
  const [outgoingAssignments, setOutgoingAssignments] = useState([]);
  const [outgoingLoading, setOutgoingLoading] = useState(false);

  // Common subjects state (for branch HOD import) & appliesTo state (for teaching HODs)
  const [commonCourses, setCommonCourses] = useState([]);
  const [selectedCommonIds, setSelectedCommonIds] = useState([]);
  const [appliesToMode, setAppliesToMode] = useState('all'); // 'all' | 'selected'
  const [assignAppliesTo, setAssignAppliesTo] = useState([]);

  useEffect(() => {
    if (isTeachingHod && (activeTab === 'precontent' || activeTab === 'merged')) {
      setActiveTab('submissions');
    }
  }, [isTeachingHod, activeTab]);

  // Generate Year-Wise PDF for ANY department: prepares Tab 3 with full year curriculum
  const handleYearPdfAction = async (e, yr) => {
    if (e && e.preventDefault) e.preventDefault();
    setError('');
    setSelectedYear(yr);
    setSelectedSem('all');

    const semsForYr = YEAR_SEMESTER_MAP[yr] || [yr * 2 - 1, yr * 2];
    const yrApprovedSubs = submissions.filter(
      (s) => semsForYr.includes(Number(s.semester)) && s.status === 'approved_by_hod'
    );
    const yrCodes = yrApprovedSubs.map((s) => s.courseCode);
    if (yrCodes.length > 0) {
      setSelectedCourseCodes((prev) => Array.from(new Set([...prev, ...yrCodes])));
    }
    const yrCommonIds = selectedCommonIds.filter((id) => {
      const c = commonCourses.find((x) => String(x.submissionId) === String(id));
      return c && semsForYr.includes(Number(c.semester));
    });

    await handleMergeBook('all', yr, yrCodes, yrCommonIds);

    setActiveTab('merged');
    setMessage(`Consolidated Year ${yr} Syllabus Book prepared for ${myDept.name}. Click "Print / Save Book as PDF" below to generate your official PDF.`);
    setTimeout(() => {
      window.scrollTo({ top: 350, behavior: 'smooth' });
    }, 100);
  };

  // Generate Semester-Wise PDF for ANY department: prepares Tab 3 with that semester's curriculum
  const handleSemPdfAction = async (e, semNum) => {
    if (e && e.preventDefault) e.preventDefault();
    setError('');
    const sNum = String(semNum);
    setSelectedSem(sNum);
    const mappedYr = SEMESTER_YEAR_MAP[Number(semNum)];
    if (mappedYr) setSelectedYear(mappedYr);

    const semApprovedSubs = submissions.filter(
      (s) => Number(s.semester) === Number(semNum) && s.status === 'approved_by_hod'
    );
    const semCodes = semApprovedSubs.map((s) => s.courseCode);
    const semCommonIds = selectedCommonIds.filter((id) => {
      const c = commonCourses.find((x) => String(x.submissionId) === String(id));
      return c && Number(c.semester) === Number(semNum);
    });

    await handleMergeBook(sNum, mappedYr || selectedYear, semCodes, semCommonIds);

    setActiveTab('merged');
    setMessage(`Semester ${semNum} Syllabus Book prepared for ${myDept.name}. Click "Print / Save Book as PDF" below to generate your official PDF.`);
    setTimeout(() => {
      window.scrollTo({ top: 350, behavior: 'smooth' });
    }, 100);
  };

  // Pre-content state
  const [preContent, setPreContent] = useState({
    collegeVision: DEFAULT_COLLEGE_VISION,
    collegeMission: DEFAULT_COLLEGE_MISSION,
    deptVision: `To be a center of excellence in ${myDept.name} education and innovative research.`,
    deptMission: `To impart in-depth knowledge in ${myDept.name}, instill problem-solving skills, and foster ethical leadership.`,
    peos: [
      'Graduates will achieve successful careers in engineering or related disciplines.',
      'Graduates will engage in lifelong learning, higher studies, and technical research.',
      'Graduates will demonstrate professional ethics and social responsibility.'
    ],
    psos: [
      `Apply core engineering principles to solve complex ${myDept.code} problems.`,
      `Design and evaluate modern systems adhering to industry standards.`
    ],
    bosMembers: [
      `Dr. ${user?.name || 'HOD'}, Chairman - Board of Studies`,
      'Subject Matter Experts & University Nominees',
      'Industry Advisory Board Members'
    ]
  });

  // Merged book state
  const [currentBook, setCurrentBook] = useState(null);
  const [merging, setMerging] = useState(false);
  const [selectedCourseCodes, setSelectedCourseCodes] = useState([]);

  // Automatically select all courses for the selected semester when submissions load
  useEffect(() => {
    if (submissions && submissions.length > 0) {
      setSelectedCourseCodes(submissions.map((s) => s.courseCode));
    } else {
      setSelectedCourseCodes([]);
    }
  }, [submissions]);

  // Load submissions, current book, and faculty accounts
  const loadDepartmentData = async () => {
    setLoading(true);
    setError('');
    try {
      const authHeader = { Authorization: `Bearer ${token}` };
      const bookSemQuery = selectedSem === 'all' ? 'all' : Number(selectedSem);
      const subsUrl = isTeachingHod
        ? `${API_URL}/syllabus/hod/submissions?department=${myDept.id}`
        : `${API_URL}/syllabus/hod/submissions?department=${myDept.id}&year=${selectedYear}&semester=${selectedSem}&schemeId=${selectedScheme}&category=${category}`;

      const [subsRes, bookRes, facReqRes, facAppRes, commonRes] = await Promise.all([
        fetch(subsUrl, { headers: authHeader }),
        isTeachingHod
          ? Promise.resolve(null)
          : fetch(
              `${API_URL}/syllabus/hod/department-book?department=${myDept.id}&semester=${bookSemQuery}&year=${selectedYear}&schemeId=${selectedScheme}&category=${category}`,
              { headers: authHeader }
            ),
        fetch(`${API_URL}/syllabus/hod/faculty-requests`, { headers: authHeader }),
        fetch(`${API_URL}/syllabus/hod/approved-faculty`, { headers: authHeader }),
        isTeachingHod
          ? Promise.resolve(null)
          : fetch(
              `${API_URL}/syllabus/hod/common-courses?department=${myDept.id}&category=${category}&year=${selectedYear}&semester=${selectedSem}&schemeId=${selectedScheme}`,
              { headers: authHeader }
            ),
      ]);

      if (subsRes.ok) {
        const subsData = await subsRes.json();
        setSubmissions(subsData);
      }
      let actualBook = null;
      if (bookRes && bookRes.ok) {
        const bookData = await bookRes.json();
        actualBook = bookData?.book || (bookData?._id ? bookData : null);
        setCurrentBook(actualBook);
        if (actualBook?.preContent) {
          setPreContent((prev) => ({ ...prev, ...actualBook.preContent }));
        }
      } else if (isTeachingHod) {
        setCurrentBook(null);
      }
      if (commonRes && commonRes.ok) {
        const commonData = await commonRes.json();
        const commonList = Array.isArray(commonData) ? commonData : [];
        setCommonCourses(commonList);
        const importedIds = new Set(
          (actualBook?.importedCommon || []).map((ic) => String(ic.submissionId))
        );
        setSelectedCommonIds(
          commonList
            .filter((c) => importedIds.has(String(c.submissionId)))
            .map((c) => String(c.submissionId))
        );
      } else if (isTeachingHod) {
        setCommonCourses([]);
        setSelectedCommonIds([]);
      }
      if (facReqRes.ok) {
        const facReqData = await facReqRes.json();
        setPendingFaculty(Array.isArray(facReqData) ? facReqData : []);
      }
      if (facAppRes.ok) {
        const facAppData = await facAppRes.json();
        setApprovedFaculty(Array.isArray(facAppData) ? facAppData : []);
      }
    } catch {
      setError('Failed to load department data.');
    } finally {
      setLoading(false);
    }
  };

  const handleReviewFaculty = async (facultyId, action) => {
    setFacultyActionLoadingId(facultyId);
    setError('');
    setMessage('');
    try {
      const res = await fetch(`${API_URL}/syllabus/hod/faculty-requests/${facultyId}/${action}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Action failed.');

      setMessage(data.message);
      loadDepartmentData();
    } catch (err) {
      setError(err.message);
    } finally {
      setFacultyActionLoadingId(null);
    }
  };

  const loadAssignments = async () => {
    setAssignmentsLoading(true);
    setOutgoingLoading(true);
    setAssignError('');
    try {
      const authHeader = { Authorization: `Bearer ${token}` };
      const [assignRes, outRes] = await Promise.all([
        fetch(`${API_URL}/syllabus/hod/assignments`, { headers: authHeader }),
        fetch(`${API_URL}/syllabus/hod/outgoing-assignments`, { headers: authHeader }),
      ]);
      if (assignRes.ok) {
        const data = await assignRes.json();
        setAssignments(Array.isArray(data) ? data : []);
      }
      if (outRes.ok) {
        const outData = await outRes.json();
        setOutgoingAssignments(Array.isArray(outData) ? outData : []);
      }
    } catch {
      setAssignError('Failed to load assigned subjects.');
    } finally {
      setAssignmentsLoading(false);
      setOutgoingLoading(false);
    }
  };

  const loadAllApprovedFaculty = async (force = false) => {
    if (!force && allApprovedFaculty.length > 0) return;
    setLoadingAllFaculty(true);
    try {
      const res = await fetch(`${API_URL}/syllabus/hod/approved-faculty?includeOther=true`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAllApprovedFaculty(Array.isArray(data) ? data : []);
      }
    } catch {
      // keep silent; approvedFaculty stays available
    } finally {
      setLoadingAllFaculty(false);
    }
  };

  const renderGroupedFacultyOptions = (list, countMap = null, excludeId = null) => {
    const filtered = excludeId ? list.filter((f) => String(f._id) !== String(excludeId)) : list;
    const ownIdSet = new Set(approvedFaculty.map((f) => String(f._id)));
    const ownList = [];
    const byDept = new Map();

    filtered.forEach((f) => {
      if (ownIdSet.has(String(f._id))) {
        ownList.push(f);
      } else {
        const deptLabel = f.department || 'Other Department';
        if (!byDept.has(deptLabel)) byDept.set(deptLabel, []);
        byDept.get(deptLabel).push(f);
      }
    });

    const otherDepts = Array.from(byDept.entries()).sort((a, b) => a[0].localeCompare(b[0]));

    const formatLabel = (f, includeDept = false) => {
      const base = `${f.name} (${f.email})${includeDept && f.department ? ` [${f.department}]` : ''}`;
      return countMap ? `${base} — ${countMap[String(f._id)] || 0} assigned` : base;
    };

    return (
      <>
        {ownList.length > 0 && (
          <optgroup label={`Own Department (${userDeptMatched?.name || user?.department || 'Your Dept'})`}>
            {ownList.map((f) => (
              <option key={f._id} value={f._id}>
                {formatLabel(f)}
              </option>
            ))}
          </optgroup>
        )}
        {otherDepts.map(([deptLabel, members]) => (
          <optgroup key={deptLabel} label={deptLabel}>
            {members.map((f) => (
              <option key={f._id} value={f._id}>
                {formatLabel(f, true)}
              </option>
            ))}
          </optgroup>
        ))}
      </>
    );
  };

  useEffect(() => {
    loadDepartmentData();
    loadAssignments();
  }, [category, selectedYear, selectedSem, selectedScheme, myDept.id]);

  const handleAssignCategoryChange = (newCat) => {
    setAssignCategory(newCat);
    const maxS = SEMESTER_COUNT[newCat] || 8;
    if (Number(assignSemester) > maxS) {
      setAssignSemester(1);
    }
  };

  const handleAssignRowChange = (idx, field, value) => {
    setAssignCourseRows((rows) =>
      rows.map((r, i) =>
        i === idx
          ? { ...r, [field]: field === 'courseCode' ? value.toUpperCase() : value }
          : r
      )
    );
  };

  const addAssignCourseRow = () => {
    setAssignCourseRows((rows) => [
      ...rows,
      { courseCode: '', courseTitle: '', ltp: '', credits: '' },
    ]);
  };

  const removeAssignCourseRow = (idx) => {
    setAssignCourseRows((rows) => (rows.length <= 1 ? rows : rows.filter((_, i) => i !== idx)));
  };

  const handleAssignSubmit = async (e) => {
    e.preventDefault();
    setAssignError('');
    setAssignResult(null);

    if (!assignFacultyId) {
      setAssignError('Please select a faculty member.');
      return;
    }

    const cleanedCourses = assignCourseRows.map((r) => ({
      courseCode: r.courseCode.trim().toUpperCase(),
      courseTitle: r.courseTitle.trim(),
      ltp: r.ltp.trim(),
      credits: r.credits !== '' ? Number(r.credits) : undefined,
    }));

    if (cleanedCourses.some((c) => !c.courseCode || !c.courseTitle)) {
      setAssignError('Every subject row requires both a Course Code and Course Title.');
      return;
    }

    if (isTeachingHod && appliesToMode === 'selected' && assignAppliesTo.length === 0) {
      setAssignError('Please select at least one branch under "Applies to", or choose "All branches".');
      return;
    }

    const schemeObj = SCHEMES.find((s) => s.id === assignSchemeId) || SCHEMES[0];
    setAssignSubmitting(true);
    try {
      const payload = {
        category: assignCategory,
        scheme: schemeObj.label,
        schemeId: assignSchemeId,
        year: Math.ceil(Number(assignSemester) / 2),
        semester: Number(assignSemester),
        facultyId: assignFacultyId,
        courses: cleanedCourses,
        allowOtherDepartment: Boolean(includeOtherFaculty),
      };
      if (isTeachingHod) {
        payload.appliesTo = appliesToMode === 'selected' ? assignAppliesTo : [];
      }

      const res = await fetch(`${API_URL}/syllabus/hod/assignments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Assignment failed.');

      const createdList = Array.isArray(data.created) ? data.created : [];
      const skippedList = Array.isArray(data.skipped) ? data.skipped : [];
      setAssignResult({ created: createdList, skipped: skippedList });
      if (createdList.length > 0 && skippedList.length === 0) {
        setAssignCourseRows([{ courseCode: '', courseTitle: '', ltp: '', credits: '' }]);
        if (isTeachingHod) {
          setAppliesToMode('all');
          setAssignAppliesTo([]);
        }
      }
      await loadAssignments();
    } catch (err) {
      setAssignError(err.message);
    } finally {
      setAssignSubmitting(false);
    }
  };

  const openReassignModal = (assignment) => {
    setReassignModalAssignment(assignment);
    setReassignFacultyId('');
    setReassignError('');
    setReassignIncludeOther(false);
  };

  const handleConfirmReassign = async () => {
    if (!reassignModalAssignment || !reassignFacultyId) return;
    setReassignSubmitting(true);
    setReassignError('');
    try {
      const res = await fetch(
        `${API_URL}/syllabus/hod/assignments/${reassignModalAssignment._id}/reassign`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            facultyId: reassignFacultyId,
            allowOtherDepartment: Boolean(reassignIncludeOther),
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Reassign failed.');

      setReassignModalAssignment(null);
      setReassignFacultyId('');
      setMessage(data.message || 'Subject reassigned successfully.');
      await Promise.all([loadAssignments(), loadDepartmentData()]);
    } catch (err) {
      setReassignError(err.message);
    } finally {
      setReassignSubmitting(false);
    }
  };

  const handleRemoveAssignment = async (assignment) => {
    if (!window.confirm(`Remove assignment ${assignment.courseCode} (${assignment.courseTitle}) from ${assignment.facultyName}?`)) {
      return;
    }
    setRemoveLoadingId(assignment._id);
    setAssignError('');
    try {
      const res = await fetch(`${API_URL}/syllabus/hod/assignments/${assignment._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Remove failed.');

      setMessage(data.message || 'Assignment removed.');
      await loadAssignments();
    } catch (err) {
      setAssignError(err.message);
    } finally {
      setRemoveLoadingId(null);
    }
  };

  // Handle Review (Approve or Reject course)
  const handleReviewSubmission = async (action) => {
    if (!reviewModalCourse) return;
    const modalCourseDeptMatched = findDeptByValue(
      reviewModalCourse.ownerDepartment || reviewModalCourse.department
    );
    const isCourseMyDept =
      user?.role === 'admin' ||
      Boolean(
        reviewModalCourse.reviewerHodId &&
          String(reviewModalCourse.reviewerHodId) === String(user?._id || user?.id)
      ) ||
      (userDeptMatched && modalCourseDeptMatched
        ? modalCourseDeptMatched.id === userDeptMatched.id
        : doDepartmentsMatch(user?.department, reviewModalCourse.department) ||
          doDepartmentsMatch(user?.department, reviewModalCourse.departmentName)) ||
      isMyDepartment;

    if (!isCourseMyDept) {
      setError(`Permission denied: You can only review and action courses in ${user?.department || 'your own department'}.`);
      setReviewModalCourse(null);
      return;
    }

    setActionLoading(true);
    try {
      const res = await fetch(`${API_URL}/syllabus/hod/review/${reviewModalCourse._id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ action, remarks })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Review failed.');

      setMessage(data.message);
      setReviewModalCourse(null);
      setRemarks('');
      loadDepartmentData();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Handle Merging
  const handleMergeBook = async (
    semOverride = null,
    yrOverride = null,
    codesOverride = null,
    commonIdsOverride = null
  ) => {
    const validSemOverride =
      typeof semOverride === 'string' || typeof semOverride === 'number' ? semOverride : null;
    const validYrOverride = typeof yrOverride === 'number' ? yrOverride : null;
    const validCodesOverride = Array.isArray(codesOverride) ? codesOverride : null;
    const validCommonOverride = Array.isArray(commonIdsOverride) ? commonIdsOverride : null;

    const semToUse = validSemOverride !== null ? validSemOverride : selectedSem;
    const yrToUse = validYrOverride !== null ? validYrOverride : selectedYear;
    const isYearWise = semToUse === 'all';
    const semsForYr = YEAR_SEMESTER_MAP[yrToUse] || [yrToUse * 2 - 1, yrToUse * 2];

    const commonIdsToMerge = validCommonOverride !== null
      ? validCommonOverride
      : selectedCommonIds.filter((id) => {
          const c = commonCourses.find((x) => String(x.submissionId) === String(id));
          if (!c) return false;
          return isYearWise
            ? semsForYr.includes(Number(c.semester))
            : Number(c.semester) === Number(semToUse);
        });

    let codesToMerge = validCodesOverride !== null ? validCodesOverride : selectedCourseCodes;
    if (
      validCodesOverride === null &&
      codesToMerge.length === 0 &&
      commonIdsToMerge.length === 0
    ) {
      const relevantSubs = submissions.filter((s) => {
        if (s.status !== 'approved_by_hod') return false;
        return isYearWise ? semsForYr.includes(Number(s.semester)) : Number(s.semester) === Number(semToUse);
      });
      codesToMerge = relevantSubs.map((s) => s.courseCode);
    }

    const approvedSubsToMerge = submissions
      .filter((s) => s.status === 'approved_by_hod' && codesToMerge.includes(s.courseCode))
      .filter((s) => isYearWise ? semsForYr.includes(Number(s.semester)) : Number(s.semester) === Number(semToUse))
      .sort((a, b) => Number(a.semester) - Number(b.semester) || (a.courseCode || '').localeCompare(b.courseCode || ''));

    const immediateMergedData = approvedSubsToMerge.map((s) => ({
      ...s.syllabusData,
      semester: s.semester,
      courseCode: s.courseCode,
      code: s.courseCode,
      courseTitle: s.courseTitle,
      title: s.courseTitle,
    }));

    const localBook = {
      ...(currentBook || {}),
      category,
      department: myDept.id,
      departmentName: myDept.name,
      schemeId: selectedScheme,
      year: yrToUse,
      semester: isYearWise ? 0 : Number(semToUse),
      semesters: isYearWise ? semsForYr : [Number(semToUse)],
      preContent,
      mergedSyllabusData: immediateMergedData,
    };

    if (immediateMergedData.length > 0 && commonIdsToMerge.length === 0) {
      setCurrentBook(localBook);
    }

    if (!isMyDepartment) {
      setActiveTab('merged');
      return;
    }

    setMerging(true);
    setError('');
    setMessage('');
    try {
      const schemeObj = SCHEMES.find((s) => s.id === selectedScheme) || SCHEMES[0];
      const mergePayload = {
        category,
        department: myDept.id,
        departmentName: myDept.name,
        scheme: schemeObj.label,
        schemeId: selectedScheme,
        year: yrToUse,
        semester: isYearWise ? 'all' : Number(semToUse),
        semesters: isYearWise ? semsForYr : [Number(semToUse)],
        preContent,
        selectedCodes: codesToMerge,
      };
      if (commonIdsToMerge.length > 0) {
        mergePayload.commonSubmissionIds = commonIdsToMerge;
      }

      const res = await fetch(`${API_URL}/syllabus/hod/merge-book`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(mergePayload)
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Merge failed.');

      setCurrentBook(data.book);
      setMessage(data.message);
      setActiveTab('merged');
    } catch (err) {
      if (immediateMergedData.length > 0) {
        setCurrentBook(localBook);
        setActiveTab('merged');
      } else {
        setError(err.message);
      }
    } finally {
      setMerging(false);
    }
  };

  // Submit compiled book to admin
  const handleSubmitToAdmin = async () => {
    if (!currentBook?._id) return;
    if (!isMyDepartment) {
      setError(`Permission denied: Only the ${myDept.name} HOD can submit this book to Admin.`);
      return;
    }
    setActionLoading(true);
    try {
      const res = await fetch(`${API_URL}/syllabus/hod/submit-to-admin/${currentBook._id}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Submission to Admin failed.');

      setCurrentBook(data.book);
      setMessage(data.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const approvedCount = submissions.filter((s) => s.status === 'approved_by_hod').length;
  const semsForYear = YEAR_SEMESTER_MAP[selectedYear] || [5, 6];
  const semsToDisplay = selectedSem === 'all' ? semsForYear : [Number(selectedSem)];

  return (
    <div className="space-y-6 pb-20 print:space-y-0 print:pb-0 print:m-0 print:p-0">
      {/* Header Banner */}
      <div className="no-print bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="font-mono text-xs font-bold px-2.5 py-0.5 bg-orange-100 text-orange-700 rounded-md">
              HOD PORTAL
            </span>
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              {isTeachingHod ? `Teaching Department • ${myDept.code}` : `${myDept.degree} • ${myDept.code}`}
            </span>
            {user?.role === 'hod' && (
              isMyDepartment ? (
                <span className="font-mono text-[10px] font-bold px-2.5 py-0.5 bg-emerald-100 text-emerald-800 rounded-md">
                  YOUR DEPARTMENT
                </span>
              ) : (
                <span className="font-mono text-[10px] font-bold px-2.5 py-0.5 bg-slate-200 text-slate-700 rounded-md">
                  VIEW ONLY
                </span>
              )
            )}
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">
            {myDept.name}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {isTeachingHod
              ? 'Assign common subjects to faculty, review submissions, and approve common courses for engineering branches to import.'
              : 'Review faculty syllabi, attach department pre-content, and merge into complete semester and year syllabus books.'}
          </p>
        </div>

        {/* Programme, Department, Year, Semester & Scheme Controls */}
        <div className="flex flex-wrap items-center gap-3">
          {isTeachingHod ? (
            <div className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700">
              {myDept.name} ({myDept.code})
            </div>
          ) : (
            <>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Programme</label>
                <select
                  value={category}
                  onChange={(e) => {
                    const newCat = e.target.value;
                    setCategory(newCat);
                    if (newCat === 'pg') {
                      if (selectedYear > 2) setSelectedYear(1);
                      setSelectedSem('all');
                      setSelectedDeptId(PG_DEPARTMENTS[0].id);
                    } else {
                      setSelectedDeptId(UG_DEPARTMENTS[0].id);
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  <option value="ug">UG (B.E.)</option>
                  <option value="pg">PG (M.Tech)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Department</label>
                <select
                  value={myDept.id}
                  onChange={(e) => handleDepartmentChange(e.target.value)}
                  className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  {availableDepts.map((d) => {
                    const isMine =
                      user?.role === 'admin' ||
                      (userDeptMatched
                        ? userDeptMatched.id === d.id
                        : doDepartmentsMatch(user?.department, d.id) ||
                          doDepartmentsMatch(user?.department, d.name) ||
                          doDepartmentsMatch(user?.department, d.code));
                    return (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.code}){user?.role === 'hod' ? (isMine ? ' ★ (Your Department)' : ' (View Only)') : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Year</label>
                <select
                  value={selectedYear}
                  onChange={(e) => {
                    const newYr = Number(e.target.value);
                    setSelectedYear(newYr);
                    setSelectedSem('all');
                  }}
                  className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  {(category === 'pg' ? [1, 2] : [1, 2, 3, 4]).map((yr) => (
                    <option key={yr} value={yr}>
                      Year {yr}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Semester</label>
                <select
                  value={selectedSem}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedSem(val);
                    if (val !== 'all') {
                      const mappedYr = SEMESTER_YEAR_MAP[Number(val)];
                      if (mappedYr) setSelectedYear(mappedYr);
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  <option value="all">
                    All (Sem {semsForYear[0]} & {semsForYear[1]})
                  </option>
                  <option value={String(semsForYear[0])}>Semester {semsForYear[0]}</option>
                  <option value={String(semsForYear[1])}>Semester {semsForYear[1]}</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Scheme</label>
                <select
                  value={selectedScheme}
                  onChange={(e) => setSelectedScheme(e.target.value)}
                  className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  {SCHEMES.map((scheme) => (
                    <option key={scheme.id} value={scheme.id}>{scheme.label}</option>
                  ))}
                </select>
              </div>
            </>
          )}

          <button
            onClick={loadDepartmentData}
            title="Refresh"
            className={`p-2.5 ${isTeachingHod ? '' : 'mt-4'} rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors`}
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Alerts */}
      {message && (
        <div className="no-print p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl text-xs flex items-center gap-2 shadow-sm">
          <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="no-print p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs flex items-center gap-2 shadow-sm">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="no-print flex flex-wrap bg-white/70 backdrop-blur p-1.5 rounded-2xl border border-slate-200 shadow-sm max-w-fit gap-1">
        <button
          onClick={() => { setError(''); setActiveTab('submissions'); }}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${activeTab === 'submissions' ? 'bg-orange-600 text-white shadow' : 'text-slate-600 hover:text-slate-900'
            }`}
        >
          <Layers className="w-4 h-4" />
          <span>1. Faculty Submissions ({submissions.length})</span>
        </button>

        {!isTeachingHod && (
          <button
            onClick={() => { setError(''); setActiveTab('precontent'); }}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${activeTab === 'precontent' ? 'bg-orange-600 text-white shadow' : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            <FileText className="w-4 h-4" />
            <span>2. Department Pre-Content</span>
          </button>
        )}

        {!isTeachingHod && (
          <button
            onClick={() => { setError(''); setActiveTab('merged'); }}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${activeTab === 'merged' ? 'bg-orange-600 text-white shadow' : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            <BookmarkCheck className="w-4 h-4" />
            <span>3. Merged Syllabus Book</span>
          </button>
        )}

        <button
          onClick={handleFacultyTabClick}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${activeTab === 'faculty' ? 'bg-orange-600 text-white shadow' : 'text-slate-600 hover:text-slate-900'
            }`}
        >
          <Users className="w-4 h-4" />
          <span>4. Faculty Approvals</span>
          {pendingFaculty.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500 text-white">
              {pendingFaculty.length}
            </span>
          )}
        </button>

        <button
          onClick={handleAssignTabClick}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${activeTab === 'assign' ? 'bg-orange-600 text-white shadow' : 'text-slate-600 hover:text-slate-900'
            }`}
        >
          <ClipboardList className="w-4 h-4" />
          <span>5. Assign Subjects</span>
        </button>
      </div>

      {/* TAB 1: FACULTY SUBMISSIONS TABLE */}
      {activeTab === 'submissions' && (() => {
        const visibleSelectedCommonIds = commonCourses
          .filter((c) => selectedCommonIds.includes(String(c.submissionId)))
          .map((c) => String(c.submissionId));
        const totalSelectedToCompile = selectedCourseCodes.length + visibleSelectedCommonIds.length;

        const renderSubmissionActions = (sub) => {
          const subDeptMatched = findDeptByValue(sub.ownerDepartment || sub.department);
          const isCourseMyDept =
            user?.role === 'admin' ||
            Boolean(
              sub.reviewerHodId &&
                String(sub.reviewerHodId) === String(user?._id || user?.id)
            ) ||
            (userDeptMatched && subDeptMatched
              ? subDeptMatched.id === userDeptMatched.id
              : doDepartmentsMatch(user?.department, sub.department) ||
                doDepartmentsMatch(user?.department, sub.departmentName)) ||
            isMyDepartment;

          return (
            <td className="p-4 text-right space-x-2">
              <a
                href={`/syllabus/${sub.category || category}/${myDept.id}/${sub.semester}/${sub.schemeId || selectedScheme}/${sub._id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                title="Open Course Syllabus Studio to Preview & Print PDF"
              >
                <Printer className="w-3.5 h-3.5 text-orange-600" />
                <span>Print PDF</span>
              </a>
              {isCourseMyDept ? (
                <button
                  type="button"
                  onClick={() => {
                    setReviewModalCourse(sub);
                    setRemarks(sub.hodRemarks || '');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-orange-50 hover:bg-orange-100 text-orange-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Review and approve or request revision for this course"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Review & Action</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-400 text-xs font-bold inline-flex items-center gap-1.5 border border-slate-200 cursor-not-allowed opacity-60"
                  title={`Disabled: Only the ${sub.departmentName || myDept.name} HOD can review, approve, or reject this subject.`}
                >
                  <Lock className="w-3.5 h-3.5 text-slate-400" />
                  <span>Review & Action (Disabled)</span>
                </button>
              )}
            </td>
          );
        };

        const renderStatusBadge = (st) => (
          <>
            {st === 'approved_by_hod' && (
              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                Approved by HOD
              </span>
            )}
            {st === 'submitted_to_hod' && (
              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                Awaiting Review
              </span>
            )}
            {st === 'revision_requested' && (
              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                Revision Requested
              </span>
            )}
            {st === 'draft' && (
              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                Draft
              </span>
            )}
          </>
        );

        if (isTeachingHod) {
          const groupMap = new Map();
          submissions.forEach((sub) => {
            const sem = Number(sub.semester) || 0;
            const sch = sub.schemeId || sub.scheme || '2022';
            const key = `${sem}__${sch}`;
            if (!groupMap.has(key)) {
              const schLabel = SCHEMES.find((s) => s.id === sch)?.label || sub.scheme || sch;
              groupMap.set(key, { key, semester: sem, schemeLabel: schLabel, items: [] });
            }
            groupMap.get(key).items.push(sub);
          });
          const teachingGroups = Array.from(groupMap.values()).sort((a, b) => a.semester - b.semester);

          return (
            <div className="space-y-6">
              <div className="p-4 bg-orange-50/70 border border-orange-200 rounded-2xl text-xs text-slate-800 flex items-center gap-2.5 shadow-sm">
                <BookOpen className="w-4 h-4 text-orange-600 shrink-0" />
                <span>
                  Common subjects approved here become available for branch HODs to import into their curriculum books. No department syllabus book is compiled here.
                </span>
              </div>

              {loading ? (
                <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-xs text-slate-500">
                  Loading submissions...
                </div>
              ) : teachingGroups.length === 0 ? (
                <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-xs text-slate-500 space-y-1">
                  <Clock className="w-6 h-6 text-slate-300 mx-auto" />
                  <p className="font-semibold text-slate-700">No submissions found for {myDept.name}.</p>
                  <p>Assign common subjects in Tab 5 so faculty can submit syllabi here.</p>
                </div>
              ) : (
                teachingGroups.map((grp) => {
                  const grpApproved = grp.items.filter((s) => s.status === 'approved_by_hod').length;
                  return (
                    <div key={grp.key} className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm">
                      <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/50">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-extrabold text-slate-900">
                            Semester {grp.semester} • {grp.schemeLabel}
                          </h3>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-800">
                            {grp.items.length} Courses
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            {grpApproved} Approved
                          </span>
                        </div>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs text-slate-700">
                          <thead className="bg-slate-50 border-b border-slate-100 font-bold text-slate-500 uppercase tracking-wider text-[10px]">
                            <tr>
                              <th className="p-4">Course Code</th>
                              <th className="p-4">Course Title</th>
                              <th className="p-4">Faculty</th>
                              <th className="p-4">Status</th>
                              <th className="p-4 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {grp.items.map((sub) => (
                              <tr key={sub._id} className="hover:bg-slate-50/50 transition-colors">
                                <td className="p-4 font-mono font-bold text-orange-700">{sub.courseCode}</td>
                                <td className="p-4 font-bold text-slate-900">
                                  <div>{sub.courseTitle}</div>
                                  <div className="text-[10px] font-semibold text-slate-500 mt-0.5">
                                    {Array.isArray(sub.appliesTo) && sub.appliesTo.length > 0
                                      ? `Applies to: ${sub.appliesTo.map((id) => getAnyDepartmentById(id)?.code || id.toUpperCase()).join(', ')}`
                                      : 'Common: All branches'}
                                  </div>
                                </td>
                                <td className="p-4">
                                  <div className="font-semibold text-slate-800">{sub.facultyName}</div>
                                  <div className="text-[11px] text-slate-400">{sub.facultyEmail}</div>
                                </td>
                                <td className="p-4">{renderStatusBadge(sub.status)}</td>
                                {renderSubmissionActions(sub)}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          );
        }

        const allCommonSelected =
          commonCourses.length > 0 && visibleSelectedCommonIds.length === commonCourses.length;

        return (
          <div className="space-y-6">
            {/* View-Only Mode Banner for outside department HODs */}
            {!isMyDepartment && (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 flex items-center gap-2.5 shadow-sm">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  <strong>View-Only Mode:</strong> You are viewing <strong>{myDept.name}</strong> as HOD of <strong>{user?.department || 'another department'}</strong>. "Review & Action" permissions are restricted to your own department.
                </span>
              </div>
            )}

            {/* Top Summary & Actions Bar */}
            <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-extrabold text-slate-900">
                    Year {selectedYear} Curriculum
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-800">
                    {semsForYear.map((s) => `Semester ${s}`).join(' & ')}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                    {selectedCourseCodes.length} of {submissions.length} Selected
                    {visibleSelectedCommonIds.length > 0 ? ` + ${visibleSelectedCommonIds.length} common` : ''}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Displaying subjects from both corresponding semesters ({semsForYear.map((s) => `Semester ${s}`).join(' and ')}), clearly separated semester-wise below.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* PDF OPTION 1: Year-Wise PDF (Combine both semesters of the selected year into one PDF) */}
                <button
                  type="button"
                  onClick={(e) => handleYearPdfAction(e, selectedYear)}
                  className="px-4 py-2 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow transition-all cursor-pointer"
                  title={`Year-Wise PDF: Generate official PDF combining Semesters ${semsForYear.join(' & ')}`}
                >
                  <Printer className="w-4 h-4 text-white" />
                  <span>Generate Year-Wise PDF (Year {selectedYear})</span>
                </button>

                {(approvedCount > 0 || visibleSelectedCommonIds.length > 0) && (
                  <button
                    onClick={handleMergeBook}
                    disabled={merging || !isMyDepartment}
                    className={`px-4 py-2 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow transition-all ${!isMyDepartment
                      ? 'bg-slate-300 text-slate-500 cursor-not-allowed opacity-60'
                      : 'bg-slate-900 hover:bg-slate-800 cursor-pointer'
                      }`}
                    title={!isMyDepartment ? `Disabled: Only the ${myDept.name} HOD can compile this syllabus book.` : undefined}
                  >
                    <BookOpen className="w-4 h-4 text-orange-400" />
                    <span>{merging ? 'Compiling...' : `Compile Book (${totalSelectedToCompile})`}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Clearly Separated Semester-Wise Sections */}
            {loading ? (
              <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-xs text-slate-500">
                Loading submissions...
              </div>
            ) : semsToDisplay.map((semNum) => {
              const semSubs = submissions.filter((s) => Number(s.semester) === semNum);
              const semSelectedCodes = selectedCourseCodes.filter((c) => semSubs.some((s) => s.courseCode === c));
              const semApprovedCount = semSubs.filter((s) => s.status === 'approved_by_hod').length;
              const allSemSelected = semSubs.length > 0 && semSelectedCodes.length === semSubs.length;

              return (
                <div key={semNum} className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm">
                  <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-slate-50/50">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          Semester {semNum}
                        </h3>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-800">
                          {semSubs.length} Courses
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          {semApprovedCount} Approved
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {semSelectedCodes.length} of {semSubs.length} subjects selected for Semester {semNum}.
                      </p>
                    </div>

                    {/* PDF OPTION 2: Semester-Wise PDF (Generate a separate PDF for the selected semester) */}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => handleSemPdfAction(e, semNum)}
                        className="px-3.5 py-1.5 bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow transition-all cursor-pointer"
                        title={`Semester-Wise PDF: Generate official PDF for Semester ${semNum}`}
                      >
                        <Printer className="w-3.5 h-3.5 text-white" />
                        <span>Generate Semester-Wise PDF (Sem {semNum})</span>
                      </button>
                    </div>
                  </div>

                  {semSubs.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500 space-y-1">
                      <Clock className="w-6 h-6 text-slate-300 mx-auto" />
                      <p className="font-semibold text-slate-700">No submissions found for Semester {semNum}.</p>
                      <p>Faculty members can format and submit their syllabi via the Syllabus Studio.</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs text-slate-700">
                        <thead className="bg-slate-50 border-b border-slate-100 font-bold text-slate-500 uppercase tracking-wider text-[10px]">
                          <tr>
                            <th className="p-4 w-10 text-center">
                              <input
                                type="checkbox"
                                checked={allSemSelected}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    const newCodes = Array.from(new Set([...selectedCourseCodes, ...semSubs.map((s) => s.courseCode)]));
                                    setSelectedCourseCodes(newCodes);
                                  } else {
                                    const semCodeSet = new Set(semSubs.map((s) => s.courseCode));
                                    setSelectedCourseCodes(selectedCourseCodes.filter((c) => !semCodeSet.has(c)));
                                  }
                                }}
                                className="w-4 h-4 rounded text-orange-600 focus:ring-orange-500 cursor-pointer"
                                title={`Select / Deselect all Semester ${semNum} courses`}
                              />
                            </th>
                            <th className="p-4">Course Code</th>
                            <th className="p-4">Course Title</th>
                            <th className="p-4">Faculty</th>
                            <th className="p-4">Status</th>
                            <th className="p-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {semSubs.map((sub) => {
                            const isSelected = selectedCourseCodes.includes(sub.courseCode);
                            return (
                              <tr key={sub._id} className={`hover:bg-slate-50/50 transition-colors ${isSelected ? 'bg-orange-50/20' : ''}`}>
                                <td className="p-4 text-center">
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={(e) => {
                                      if (e.target.checked) {
                                        setSelectedCourseCodes((prev) => [...prev, sub.courseCode]);
                                      } else {
                                        setSelectedCourseCodes((prev) => prev.filter((c) => c !== sub.courseCode));
                                      }
                                    }}
                                    className="w-4 h-4 rounded text-orange-600 focus:ring-orange-500 cursor-pointer"
                                  />
                                </td>
                                <td className="p-4 font-mono font-bold text-orange-700">{sub.courseCode}</td>
                                <td className="p-4 font-bold text-slate-900">{sub.courseTitle}</td>
                                <td className="p-4">
                                  <div className="font-semibold text-slate-800">{sub.facultyName}</div>
                                  <div className="text-[11px] text-slate-400">{sub.facultyEmail}</div>
                                </td>
                                <td className="p-4">{renderStatusBadge(sub.status)}</td>
                                {renderSubmissionActions(sub)}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Common Subjects from other departments */}
            {!loading && (
              <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm">
                <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-slate-50/50">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-extrabold text-slate-900">
                        Common Subjects from other departments
                      </h3>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-800">
                        {commonCourses.length} Available
                      </span>
                      {visibleSelectedCommonIds.length > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          {visibleSelectedCommonIds.length} Selected
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Approved common courses offered by Mathematics, Physics, Chemistry, Humanities, or PE&Y applicable to {myDept.name}. Check to include in your compiled book.
                    </p>
                  </div>
                </div>

                {commonCourses.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    No approved common subjects available yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-slate-700">
                      <thead className="bg-slate-50 border-b border-slate-100 font-bold text-slate-500 uppercase tracking-wider text-[10px]">
                        <tr>
                          <th className="p-4 w-10 text-center">
                            <input
                              type="checkbox"
                              checked={allCommonSelected}
                              disabled={!isMyDepartment}
                              onChange={(e) => {
                                const visibleSet = new Set(commonCourses.map((c) => String(c.submissionId)));
                                if (e.target.checked) {
                                  setSelectedCommonIds((prev) => Array.from(new Set([...prev, ...visibleSet])));
                                } else {
                                  setSelectedCommonIds((prev) => prev.filter((id) => !visibleSet.has(String(id))));
                                }
                              }}
                              className="w-4 h-4 rounded text-orange-600 focus:ring-orange-500 cursor-pointer disabled:opacity-50"
                              title="Select / Deselect all common subjects"
                            />
                          </th>
                          <th className="p-4">Course Code</th>
                          <th className="p-4">Course Title</th>
                          <th className="p-4">Offering Dept</th>
                          <th className="p-4">Semester</th>
                          <th className="p-4">Faculty</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {commonCourses.map((c) => {
                          const cid = String(c.submissionId);
                          const isChecked = selectedCommonIds.includes(cid);
                          return (
                            <tr key={cid} className={`hover:bg-slate-50/50 transition-colors ${isChecked ? 'bg-orange-50/20' : ''}`}>
                              <td className="p-4 text-center">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  disabled={!isMyDepartment}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setSelectedCommonIds((prev) => Array.from(new Set([...prev, cid])));
                                    } else {
                                      setSelectedCommonIds((prev) => prev.filter((id) => id !== cid));
                                    }
                                  }}
                                  className="w-4 h-4 rounded text-orange-600 focus:ring-orange-500 cursor-pointer disabled:opacity-50"
                                />
                              </td>
                              <td className="p-4 font-mono font-bold text-orange-700">{c.courseCode}</td>
                              <td className="p-4 font-bold text-slate-900">
                                <div>{c.courseTitle}</div>
                                {(c.ltp || c.credits !== undefined) && (
                                  <div className="text-[10px] font-semibold text-slate-400 mt-0.5">
                                    {c.ltp ? `L-T-P: ${c.ltp}` : ''}
                                    {c.ltp && c.credits !== undefined ? ' • ' : ''}
                                    {c.credits !== undefined ? `Credits: ${c.credits}` : ''}
                                  </div>
                                )}
                              </td>
                              <td className="p-4">
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700">
                                  {c.ownerDepartment?.code || c.ownerDepartment?.name || 'COMMON'}
                                </span>
                              </td>
                              <td className="p-4 font-semibold text-slate-700">Sem {c.semester}</td>
                              <td className="p-4 text-slate-700 font-semibold">{c.facultyName}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* TAB 2: DEPARTMENT PRE-CONTENT EDITOR */}
      {activeTab === 'precontent' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 space-y-6 shadow-sm max-w-4xl">
          {!isMyDepartment && (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>View-Only Mode:</strong> Department pre-content and compilation for <strong>{myDept.name}</strong> can only be updated by the {myDept.name} HOD.
              </span>
            </div>
          )}
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Department & College Pre-Content
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              This content appears on the front pages of the merged syllabus book for {myDept.name}.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                College Vision (SDMCET)
              </label>
              <textarea
                rows="2"
                readOnly={!isMyDepartment}
                value={preContent.collegeVision}
                onChange={(e) => setPreContent({ ...preContent, collegeVision: e.target.value })}
                className={`w-full p-3 border border-slate-200 rounded-xl text-xs ${!isMyDepartment ? 'bg-slate-100 text-slate-500 cursor-not-allowed' : 'bg-slate-50'
                  }`}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                College Mission (SDMCET)
              </label>
              <textarea
                rows="2"
                readOnly={!isMyDepartment}
                value={preContent.collegeMission}
                onChange={(e) => setPreContent({ ...preContent, collegeMission: e.target.value })}
                className={`w-full p-3 border border-slate-200 rounded-xl text-xs ${!isMyDepartment ? 'bg-slate-100 text-slate-500 cursor-not-allowed' : 'bg-slate-50'
                  }`}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Department Vision
                </label>
                <textarea
                  rows="3"
                  readOnly={!isMyDepartment}
                  value={preContent.deptVision}
                  onChange={(e) => setPreContent({ ...preContent, deptVision: e.target.value })}
                  className={`w-full p-3 border border-slate-200 rounded-xl text-xs ${!isMyDepartment ? 'bg-slate-100 text-slate-500 cursor-not-allowed' : 'bg-slate-50'
                    }`}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Department Mission
                </label>
                <textarea
                  rows="3"
                  readOnly={!isMyDepartment}
                  value={preContent.deptMission}
                  onChange={(e) => setPreContent({ ...preContent, deptMission: e.target.value })}
                  className={`w-full p-3 border border-slate-200 rounded-xl text-xs ${!isMyDepartment ? 'bg-slate-100 text-slate-500 cursor-not-allowed' : 'bg-slate-50'
                    }`}
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={handleMergeBook}
                disabled={merging || !isMyDepartment}
                className={`px-5 py-2.5 text-white text-xs font-bold rounded-xl shadow transition-all ${!isMyDepartment
                  ? 'bg-slate-300 text-slate-500 cursor-not-allowed opacity-60'
                  : 'bg-orange-600 hover:bg-orange-700 cursor-pointer'
                  }`}
                title={!isMyDepartment ? `Disabled: Only the ${myDept.name} HOD can save and compile.` : undefined}
              >
                {merging ? 'Saving & Updating...' : 'Save & Compile Book'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: MERGED SYLLABUS BOOK & SUBMIT TO ADMIN */}
      {activeTab === 'merged' && (
        <div className="space-y-6 print:space-y-0 print:m-0 print:p-0">
          <div className="no-print bg-white rounded-3xl border border-slate-200 p-6 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-extrabold text-slate-900">
                  Consolidated Syllabus Book • Year {selectedYear} ({selectedSem === 'all' ? `Semesters ${semsForYear.join(' & ')}` : `Semester ${selectedSem}`})
                </h2>
                {currentBook?.status === 'submitted_to_admin' && (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                    Awaiting Admin Approval
                  </span>
                )}
                {currentBook?.status === 'approved_by_admin' && (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                    Official College Approved
                  </span>
                )}
                {currentBook?.status === 'revision_requested' && (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                    Admin Requested Changes
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {currentBook?.mergedSyllabusData?.length || 0} subjects included in this compiled edition.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleMergeBook}
                disabled={merging || !isMyDepartment}
                className={`px-4 py-2 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-colors ${!isMyDepartment
                  ? 'bg-slate-200 text-slate-400 cursor-not-allowed opacity-60'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer'
                  }`}
                title={!isMyDepartment ? `Disabled: Only the ${myDept.name} HOD can re-compile this syllabus book.` : undefined}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Re-compile</span>
              </button>

              {currentBook && currentBook.status !== 'approved_by_admin' && (
                <button
                  onClick={handleSubmitToAdmin}
                  disabled={actionLoading || !isMyDepartment}
                  className={`px-5 py-2 text-white text-xs font-bold rounded-xl shadow flex items-center gap-2 transition-all ${!isMyDepartment
                    ? 'bg-slate-300 text-slate-500 cursor-not-allowed opacity-60'
                    : 'bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 cursor-pointer'
                    }`}
                  title={!isMyDepartment ? `Disabled: Only the ${myDept.name} HOD can submit to Admin.` : undefined}
                >
                  <Send className="w-4 h-4" />
                  <span>Submit to Admin for Approval</span>
                </button>
              )}
            </div>
          </div>

          {currentBook?.adminRemarks && (
            <div className="no-print p-4 bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl text-xs flex items-start gap-2 shadow-sm">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">Admin Remarks: </span>
                <span>{currentBook.adminRemarks}</span>
              </div>
            </div>
          )}

          {/* Render Complete Merged Syllabus Book */}
          {(!currentBook || !currentBook.mergedSyllabusData || currentBook.mergedSyllabusData.length === 0) ? (
            <div className="no-print bg-white rounded-3xl border border-slate-200 p-12 text-center text-xs text-slate-500 space-y-3 max-w-2xl mx-auto shadow-sm">
              <BookOpen className="w-10 h-10 text-orange-400 mx-auto" />
              <h3 className="text-sm font-extrabold text-slate-800">
                No Syllabus Book Compiled Yet for Year {selectedYear}
              </h3>
              <p>
                Please approve faculty submissions in Tab 1, then click <strong>"Compile Book"</strong> or <strong>"Re-compile"</strong> to generate the official Board of Studies syllabus book.
              </p>
              <button
                type="button"
                onClick={handleMergeBook}
                disabled={merging || !isMyDepartment}
                className={`px-5 py-2.5 text-white text-xs font-bold rounded-xl shadow inline-flex items-center gap-2 transition-all ${!isMyDepartment
                  ? 'bg-slate-300 text-slate-500 cursor-not-allowed opacity-60'
                  : 'bg-orange-600 hover:bg-orange-700 cursor-pointer'
                  }`}
                title={!isMyDepartment ? `Disabled: Only the ${myDept.name} HOD can compile.` : undefined}
              >
                <RefreshCw className={`w-4 h-4 ${merging ? 'animate-spin' : ''}`} />
                <span>{merging ? 'Compiling Book...' : 'Compile Syllabus Book Now'}</span>
              </button>
            </div>
          ) : (
            <MergedSyllabusBook
              book={currentBook}
              myDept={myDept}
              preContent={preContent}
              selectedYear={selectedYear}
              selectedSem={selectedSem}
            />
          )}
        </div>
      )}

      {/* TAB 4: FACULTY APPROVALS */}
      {activeTab === 'faculty' && (
        <div className="space-y-6">
          {/* Department-Scoped Notice */}
          {!isMyDepartment && (
            <div className="p-4 bg-orange-50 border border-orange-200 rounded-2xl text-xs text-orange-900 flex items-center gap-2.5">
              <Users className="w-4 h-4 text-orange-600 shrink-0" />
              <span>
                <strong>Department Scoped Approvals:</strong> You are logged in as HOD of <strong>{user?.department}</strong>. Faculty registration requests and approved staff shown below are strictly scoped to your registered department.
              </span>
            </div>
          )}

          {/* Pending Faculty Registrations Card */}
          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-extrabold text-slate-800 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-orange-500" />
                  <span>Pending Faculty Registrations ({pendingFaculty.length})</span>
                  <span className="font-mono text-xs font-bold px-2 py-0.5 bg-orange-100 text-orange-700 rounded-md">
                    {user?.department || myDept.name}
                  </span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Review and approve new faculty members for {user?.department || myDept.name}.
                </p>
              </div>
            </div>

            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500">Loading requests...</div>
            ) : pendingFaculty.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 space-y-1">
                <Check className="w-6 h-6 text-emerald-500 mx-auto mb-1" />
                <p className="font-bold text-slate-700">No pending faculty requests</p>
                <p>New faculty signups for {user?.department || myDept.name} will appear here for your approval.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 border-b border-slate-100 font-bold text-slate-500 uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="p-4">Faculty Name</th>
                      <th className="p-4">Institutional Email</th>
                      <th className="p-4">Requested On</th>
                      <th className="p-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pendingFaculty.map((f) => (
                      <tr key={f._id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="p-4 font-bold text-slate-900">{f.name}</td>
                        <td className="p-4 font-mono text-slate-600">{f.email}</td>
                        <td className="p-4 text-slate-400">
                          {f.createdAt ? new Date(f.createdAt).toLocaleDateString() : 'Recent'}
                        </td>
                        <td className="p-4 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() => handleReviewFaculty(f._id, 'reject')}
                            disabled={facultyActionLoadingId === f._id}
                            className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition-colors cursor-pointer"
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReviewFaculty(f._id, 'approve')}
                            disabled={facultyActionLoadingId === f._id}
                            className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow transition-colors cursor-pointer"
                          >
                            {facultyActionLoadingId === f._id ? 'Approving...' : 'Approve Faculty'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Approved Department Faculty Card */}
          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="p-5 border-b border-slate-100">
              <h2 className="text-sm font-extrabold text-slate-800 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-emerald-600" />
                <span>Active Department Faculty ({approvedFaculty.length})</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Faculty members eligible to author and submit syllabi in {user?.department || myDept.name}.
              </p>
            </div>

            {approvedFaculty.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No active faculty members found.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 border-b border-slate-100 font-bold text-slate-500 uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="p-4">Faculty Name</th>
                      <th className="p-4">Email</th>
                      <th className="p-4">Status</th>
                      <th className="p-4">Approved On</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {approvedFaculty.map((f) => (
                      <tr key={f._id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="p-4 font-bold text-slate-900">{f.name}</td>
                        <td className="p-4 font-mono text-slate-600">{f.email}</td>
                        <td className="p-4">
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            Active / Approved
                          </span>
                        </td>
                        <td className="p-4 text-slate-400">
                          {f.approvedAt ? new Date(f.approvedAt).toLocaleDateString() : 'Yes'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: ASSIGN SUBJECTS */}
      {activeTab === 'assign' && (() => {
        const assignedCountByFaculty = assignments.reduce((acc, a) => {
          const fid = String(a.facultyId || '');
          if (fid) acc[fid] = (acc[fid] || 0) + 1;
          return acc;
        }, {});

        const maxSemForForm = SEMESTER_COUNT[assignCategory] || 8;
        const formSemOptions = Array.from({ length: maxSemForForm }, (_, i) => i + 1);

        const searchLower = filterAssignSearch.trim().toLowerCase();
        const filteredAssignments = assignments.filter((a) => {
          if (filterAssignSem !== 'all' && Number(a.semester) !== Number(filterAssignSem)) return false;
          if (filterAssignScheme !== 'all' && String(a.schemeId) !== String(filterAssignScheme)) return false;
          if (searchLower) {
            const haystack = `${a.courseCode} ${a.courseTitle} ${a.facultyName} ${a.facultyEmail}`.toLowerCase();
            if (!haystack.includes(searchLower)) return false;
          }
          return true;
        });

        const groupedMap = new Map();
        filteredAssignments.forEach((a) => {
          const key = String(a.facultyId || a.facultyEmail || 'unknown');
          if (!groupedMap.has(key)) {
            groupedMap.set(key, {
              facultyId: key,
              facultyName: a.facultyName || 'Faculty',
              facultyEmail: a.facultyEmail || '',
              items: [],
            });
          }
          groupedMap.get(key).items.push(a);
        });
        const facultyGroups = Array.from(groupedMap.values());

        const statusBadge = (st) => {
          if (st === 'approved_by_hod') {
            return <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">Approved</span>;
          }
          if (st === 'submitted_to_hod') {
            return <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">Submitted</span>;
          }
          if (st === 'revision_requested') {
            return <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">Revision requested</span>;
          }
          if (st === 'draft') {
            return <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800">Draft</span>;
          }
          return <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">Not started</span>;
        };

        return (
          <div className="space-y-6">
            {/* Assignment Creation Form Card */}
            <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                    <ClipboardList className="w-4 h-4 text-orange-600" />
                    <span>Assign Subjects to Faculty</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Assign one or more courses in <strong>{user?.department || myDept.name}</strong> to an approved faculty member.
                  </p>
                </div>
              </div>

              {assignError && (
                <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{assignError}</span>
                </div>
              )}

              {assignResult && (
                <div className="space-y-2">
                  {assignResult.created.length > 0 && (
                    <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl text-xs space-y-1">
                      <div className="font-bold flex items-center gap-1.5">
                        <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>Assigned {assignResult.created.length} subject(s) successfully:</span>
                      </div>
                      <div className="pl-5 font-mono">
                        {assignResult.created.map((c) => `${c.courseCode} (${c.courseTitle})`).join(', ')}
                      </div>
                    </div>
                  )}
                  {assignResult.skipped.length > 0 && (
                    <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl text-xs space-y-1">
                      <div className="font-bold flex items-center gap-1.5">
                        <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>Skipped {assignResult.skipped.length} subject(s):</span>
                      </div>
                      <ul className="list-disc pl-6 space-y-0.5">
                        {assignResult.skipped.map((s, idx) => (
                          <li key={idx}>
                            <strong className="font-mono">{s.courseCode}</strong> ({s.courseTitle}): {s.reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              <form onSubmit={handleAssignSubmit} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Programme</label>
                    <select
                      value={assignCategory}
                      onChange={(e) => handleAssignCategoryChange(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    >
                      <option value="ug">UG (B.E.)</option>
                      <option value="pg">PG (M.Tech)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Semester</label>
                    <select
                      value={assignSemester}
                      onChange={(e) => setAssignSemester(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    >
                      {formSemOptions.map((s) => (
                        <option key={s} value={s}>
                          Semester {s}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Scheme</label>
                    <select
                      value={assignSchemeId}
                      onChange={(e) => setAssignSchemeId(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    >
                      {SCHEMES.map((sch) => (
                        <option key={sch.id} value={sch.id}>
                          {sch.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Assign To Faculty</label>
                    <select
                      value={assignFacultyId}
                      onChange={(e) => setAssignFacultyId(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    >
                      <option value="">
                        {loadingAllFaculty && includeOtherFaculty
                          ? 'Loading all departments faculty...'
                          : '-- Select approved faculty --'}
                      </option>
                      {includeOtherFaculty
                        ? renderGroupedFacultyOptions(allApprovedFaculty, assignedCountByFaculty)
                        : approvedFaculty.map((f) => (
                            <option key={f._id} value={f._id}>
                              {f.name} ({f.email}) — {assignedCountByFaculty[String(f._id)] || 0} assigned
                            </option>
                          ))}
                    </select>
                    <label className="mt-2 inline-flex items-center gap-2 text-[11px] font-semibold text-slate-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={includeOtherFaculty}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setIncludeOtherFaculty(checked);
                          if (checked) {
                            loadAllApprovedFaculty();
                          } else {
                            const stillInOwn = approvedFaculty.some(
                              (f) => String(f._id) === String(assignFacultyId)
                            );
                            if (!stillInOwn) setAssignFacultyId('');
                          }
                        }}
                        className="rounded text-orange-600 focus:ring-orange-500"
                      />
                      <span>Include faculty from other departments</span>
                    </label>
                  </div>
                </div>

                {isTeachingHod && (
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold text-slate-800">Applies To (Branches)</span>
                        <p className="text-[11px] text-slate-500">
                          Choose whether this common subject is available to all UG engineering branches or specific branches.
                        </p>
                      </div>
                      <div className="flex items-center gap-3 text-xs font-bold">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700">
                          <input
                            type="radio"
                            name="appliesToMode"
                            checked={appliesToMode === 'all'}
                            onChange={() => {
                              setAppliesToMode('all');
                              setAssignAppliesTo([]);
                            }}
                            className="text-orange-600 focus:ring-orange-500"
                          />
                          <span>All branches</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700">
                          <input
                            type="radio"
                            name="appliesToMode"
                            checked={appliesToMode === 'selected'}
                            onChange={() => setAppliesToMode('selected')}
                            className="text-orange-600 focus:ring-orange-500"
                          />
                          <span>Selected branches</span>
                        </label>
                      </div>
                    </div>

                    {appliesToMode === 'selected' && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 pt-1">
                        {UG_DEPARTMENTS.map((b) => {
                          const checked = assignAppliesTo.includes(b.id);
                          return (
                            <label
                              key={b.id}
                              className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${checked
                                ? 'bg-orange-50 border-orange-300 text-orange-900'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setAssignAppliesTo((prev) => Array.from(new Set([...prev, b.id])));
                                  } else {
                                    setAssignAppliesTo((prev) => prev.filter((id) => id !== b.id));
                                  }
                                }}
                                className="rounded text-orange-600 focus:ring-orange-500"
                              />
                              <span className="truncate">{b.code} — {b.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Dynamic Subject Rows */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700">Subjects to Assign</span>
                    <button
                      type="button"
                      onClick={addAssignCourseRow}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-orange-600" />
                      <span>+ Add another subject</span>
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {assignCourseRows.map((row, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center bg-slate-50 p-3 rounded-2xl border border-slate-200"
                      >
                        <div className="sm:col-span-3">
                          <input
                            type="text"
                            placeholder="Course Code * (e.g. 22UCSC501)"
                            value={row.courseCode}
                            onChange={(e) => handleAssignRowChange(idx, 'courseCode', e.target.value)}
                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-orange-500"
                          />
                        </div>
                        <div className="sm:col-span-5">
                          <input
                            type="text"
                            placeholder="Course Title *"
                            value={row.courseTitle}
                            onChange={(e) => handleAssignRowChange(idx, 'courseTitle', e.target.value)}
                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-orange-500"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <input
                            type="text"
                            placeholder="L-T-P (opt)"
                            value={row.ltp}
                            onChange={(e) => handleAssignRowChange(idx, 'ltp', e.target.value)}
                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono text-center focus:outline-none focus:ring-2 focus:ring-orange-500"
                          />
                        </div>
                        <div className="sm:col-span-1">
                          <input
                            type="number"
                            min="0"
                            placeholder="Cr"
                            value={row.credits}
                            onChange={(e) => handleAssignRowChange(idx, 'credits', e.target.value)}
                            className="w-full px-2 py-2 bg-white border border-slate-200 rounded-xl text-xs text-center font-bold focus:outline-none focus:ring-2 focus:ring-orange-500"
                          />
                        </div>
                        <div className="sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => removeAssignCourseRow(idx)}
                            disabled={assignCourseRows.length <= 1}
                            title="Remove subject row"
                            className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={
                      assignSubmitting ||
                      (includeOtherFaculty ? allApprovedFaculty.length === 0 : approvedFaculty.length === 0)
                    }
                    className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shadow transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {assignSubmitting ? 'Assigning...' : 'Assign'}
                  </button>
                </div>
              </form>
            </div>

            {/* Assigned Subjects Table Grouped by Faculty */}
            <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm">
              <div className="p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-50/50">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Assigned Subjects ({filteredAssignments.length})
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Grouped by faculty member with live syllabus progress.
                  </p>
                </div>

                {/* Filters */}
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={filterAssignSem}
                    onChange={(e) => setFilterAssignSem(e.target.value)}
                    className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700"
                  >
                    <option value="all">All Semesters</option>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                      <option key={s} value={String(s)}>Semester {s}</option>
                    ))}
                  </select>

                  <select
                    value={filterAssignScheme}
                    onChange={(e) => setFilterAssignScheme(e.target.value)}
                    className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700"
                  >
                    <option value="all">All Schemes</option>
                    {SCHEMES.map((sch) => (
                      <option key={sch.id} value={sch.id}>{sch.label}</option>
                    ))}
                  </select>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Search code, title or faculty..."
                      value={filterAssignSearch}
                      onChange={(e) => setFilterAssignSearch(e.target.value)}
                      className="pl-8 pr-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                </div>
              </div>

              {assignmentsLoading ? (
                <div className="p-8 text-center text-xs text-slate-500">Loading assigned subjects...</div>
              ) : facultyGroups.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500 space-y-1">
                  <ClipboardList className="w-7 h-7 text-slate-300 mx-auto mb-1" />
                  <p className="font-bold text-slate-700">No subjects assigned yet.</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {facultyGroups.map((grp) => (
                    <div key={grp.facultyId}>
                      <div className="px-5 py-3 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-extrabold text-slate-900">{grp.facultyName}</span>
                          {grp.facultyEmail && (
                            <span className="text-[11px] font-mono text-slate-500">({grp.facultyEmail})</span>
                          )}
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-800">
                          {grp.items.length} Subject{grp.items.length !== 1 ? 's' : ''}
                        </span>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs text-slate-700">
                          <thead className="bg-white border-b border-slate-100 font-bold text-slate-400 uppercase tracking-wider text-[10px]">
                            <tr>
                              <th className="px-5 py-2.5">Subject Code & Title</th>
                              <th className="px-4 py-2.5">Semester</th>
                              <th className="px-4 py-2.5">Scheme</th>
                              <th className="px-4 py-2.5">Status</th>
                              <th className="px-5 py-2.5 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {grp.items.map((a) => {
                              const canReassign = ['not_started', 'draft', 'revision_requested'].includes(a.status);
                              const canRemove = a.status === 'not_started';
                              return (
                                <tr key={a._id} className="hover:bg-slate-50/50 transition-colors">
                                  <td className="px-5 py-3">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-mono font-bold text-orange-700">{a.courseCode}</span>
                                      <span className="font-bold text-slate-900">{a.courseTitle}</span>
                                    </div>
                                    {(a.ltp || a.credits !== undefined) && (
                                      <div className="text-[11px] text-slate-400 mt-0.5">
                                        {a.ltp ? `L-T-P: ${a.ltp}` : ''}
                                        {a.ltp && a.credits !== undefined ? ' • ' : ''}
                                        {a.credits !== undefined ? `Credits: ${a.credits}` : ''}
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 font-semibold text-slate-700">
                                    <div>Sem {a.semester} ({(a.category || 'ug').toUpperCase()})</div>
                                    {a.isCommon && (
                                      <div className="text-[10px] font-bold text-orange-700 mt-0.5">
                                        {Array.isArray(a.appliesTo) && a.appliesTo.length > 0
                                          ? `Applies to: ${a.appliesTo.map((id) => getAnyDepartmentById(id)?.code || id.toUpperCase()).join(', ')}`
                                          : 'Common: All branches'}
                                      </div>
                                    )}
                                    {a.isCrossDepartment && (
                                      <div className="text-[10px] font-bold text-sky-700 mt-0.5">
                                        Cross-dept • {a.facultyDepartment || 'External'}
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-slate-600">{a.scheme || a.schemeId}</td>
                                  <td className="px-4 py-3">{statusBadge(a.status)}</td>
                                  <td className="px-5 py-3 text-right space-x-2">
                                    <button
                                      type="button"
                                      onClick={() => openReassignModal(a)}
                                      disabled={!canReassign}
                                      title={canReassign ? 'Reassign subject to another faculty' : 'Cannot reassign after submission to HOD'}
                                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                    >
                                      Reassign
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveAssignment(a)}
                                      disabled={!canRemove || removeLoadingId === a._id}
                                      title={canRemove ? 'Remove assignment' : 'Faculty already started; reassign instead.'}
                                      className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                    >
                                      {removeLoadingId === a._id ? 'Removing...' : 'Remove'}
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Read-only Outgoing Cross-Department Assignments */}
            <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm">
              <div className="p-5 border-b border-slate-100 bg-slate-50/50">
                <h3 className="text-sm font-extrabold text-slate-900">
                  Your faculty teaching other departments ({outgoingAssignments.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Read-only view of your department's faculty members assigned to teach subjects for other departments. Those submissions are reviewed by the assigning department's HOD.
                </p>
              </div>

              {outgoingLoading ? (
                <div className="p-8 text-center text-xs text-slate-500">Loading...</div>
              ) : outgoingAssignments.length === 0 ? (
                <div className="p-8 text-center text-xs font-semibold text-slate-500">
                  None
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-700">
                    <thead className="bg-slate-50 border-b border-slate-100 font-bold text-slate-500 uppercase tracking-wider text-[10px]">
                      <tr>
                        <th className="p-4">Faculty</th>
                        <th className="p-4">Subject</th>
                        <th className="p-4">Teaching For Dept</th>
                        <th className="p-4">Assigned By</th>
                        <th className="p-4">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {outgoingAssignments.map((o) => (
                        <tr key={o._id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="p-4">
                            <div className="font-bold text-slate-900">{o.facultyName}</div>
                            {o.facultyEmail && (
                              <div className="text-[11px] text-slate-400">{o.facultyEmail}</div>
                            )}
                          </td>
                          <td className="p-4">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-bold text-orange-700">{o.courseCode}</span>
                              <span className="font-bold text-slate-900">{o.courseTitle}</span>
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              Sem {o.semester} ({(o.category || 'ug').toUpperCase()}) • {o.scheme || o.schemeId}
                            </div>
                          </td>
                          <td className="p-4">
                            <span className="px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-sky-100 text-sky-800">
                              {o.targetDepartment?.code || o.department}
                            </span>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {o.targetDepartment?.name || o.departmentName || o.department}
                            </div>
                          </td>
                          <td className="p-4 font-semibold text-slate-700">
                            {o.assignedByName || 'HOD'}
                          </td>
                          <td className="p-4">{statusBadge(o.status)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* REASSIGN SUBJECT MODAL */}
      {reassignModalAssignment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="bg-white rounded-3xl border border-slate-200 max-w-md w-full shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <span className="font-mono text-xs font-bold text-orange-600">
                  {reassignModalAssignment.courseCode}
                </span>
                <h3 className="text-base font-extrabold text-slate-900">Reassign Subject</h3>
              </div>
              <button
                type="button"
                onClick={() => !reassignSubmitting && setReassignModalAssignment(null)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-xl cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-1">
                <div className="font-bold text-slate-900">{reassignModalAssignment.courseTitle}</div>
                <div className="text-slate-500">
                  Current Faculty: <strong>{reassignModalAssignment.facultyName}</strong>
                </div>
                {reassignModalAssignment.status !== 'not_started' && (
                  <div className="text-amber-700 font-semibold">
                    Note: Existing {reassignModalAssignment.status.replace('_', ' ')} syllabus will be transferred to the new faculty.
                  </div>
                )}
              </div>

              {reassignError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{reassignError}</span>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">New Faculty Member</label>
                <select
                  value={reassignFacultyId}
                  onChange={(e) => setReassignFacultyId(e.target.value)}
                  disabled={reassignSubmitting}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  <option value="">
                    {loadingAllFaculty && reassignIncludeOther
                      ? 'Loading all departments faculty...'
                      : '-- Select faculty --'}
                  </option>
                  {reassignIncludeOther
                    ? renderGroupedFacultyOptions(allApprovedFaculty, null, reassignModalAssignment.facultyId)
                    : approvedFaculty
                        .filter((f) => String(f._id) !== String(reassignModalAssignment.facultyId))
                        .map((f) => (
                          <option key={f._id} value={f._id}>
                            {f.name} ({f.email})
                          </option>
                        ))}
                </select>
                <label className="mt-2 inline-flex items-center gap-2 text-[11px] font-semibold text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={reassignIncludeOther}
                    disabled={reassignSubmitting}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setReassignIncludeOther(checked);
                      if (checked) {
                        loadAllApprovedFaculty();
                      } else {
                        const stillInOwn = approvedFaculty.some(
                          (f) => String(f._id) === String(reassignFacultyId)
                        );
                        if (!stillInOwn) setReassignFacultyId('');
                      }
                    }}
                    className="rounded text-orange-600 focus:ring-orange-500"
                  />
                  <span>Include faculty from other departments</span>
                </label>
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setReassignModalAssignment(null)}
                disabled={reassignSubmitting}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReassign}
                disabled={reassignSubmitting || !reassignFacultyId}
                className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shadow cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {reassignSubmitting ? 'Reassigning...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REVIEW COURSE MODAL */}
      {reviewModalCourse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white rounded-3xl border border-slate-200 max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="p-4 sm:p-6 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <span className="font-mono text-xs font-bold text-orange-600">
                  {reviewModalCourse.courseCode}
                </span>
                <h3 className="text-base font-extrabold text-slate-900">
                  {reviewModalCourse.courseTitle}
                </h3>
                <div className="text-xs text-slate-500">
                  Submitted by {reviewModalCourse.facultyName} ({reviewModalCourse.facultyEmail})
                </div>
              </div>

              <button
                onClick={() => setReviewModalCourse(null)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body: Syllabus Document Preview */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
              <SyllabusDocument
                course={reviewModalCourse.syllabusData}
                footerLeft={`Semester ${selectedSem} • ${myDept.name}`}
                editable={false}
              />

              {/* Review Remarks Field */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  HOD Review Remarks / Feedback:
                </label>
                <input
                  type="text"
                  placeholder="e.g. Looks good, approved! OR Please update reference textbook editions in Unit 3."
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800"
                />
              </div>
            </div>

            {/* Modal Footer Actions */}
            <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => handleReviewSubmission('reject')}
                disabled={actionLoading}
                className="px-4 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-colors"
              >
                <XCircle className="w-4 h-4" />
                <span>Request Revision</span>
              </button>

              <button
                type="button"
                onClick={() => handleReviewSubmission('approve')}
                disabled={actionLoading}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow transition-colors"
              >
                <CheckCircle className="w-4 h-4" />
                <span>Approve Syllabus</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
