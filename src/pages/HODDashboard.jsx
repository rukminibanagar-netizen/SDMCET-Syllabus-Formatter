import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { API_URL } from '../api';
import { UG_DEPARTMENTS, PG_DEPARTMENTS } from '../data/departments';
import { SCHEMES } from '../data/schemes';
import SyllabusDocument from '../components/SyllabusDocument';
import MergedSyllabusBook from '../components/MergedSyllabusBook';
import { doDepartmentsMatch } from '../utils/deptHelper';
import {
  BookOpen, CheckCircle, XCircle, Clock, Send,
  FileText, Layers, AlertCircle, Eye, Check, X,
  RefreshCw, ChevronRight, BookmarkCheck, Award,
  Users, UserCheck, Mail, GraduationCap, Download, Lock, Printer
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

export default function HODDashboard() {
  const { user } = useAuth();
  const token = localStorage.getItem('token');

  const [category, setCategory] = useState('ug');

  // Selected department state (defaults to user's registered department)
  const [selectedDeptId, setSelectedDeptId] = useState(() => {
    if (user?.department) {
      const allDepts = [...UG_DEPARTMENTS, ...PG_DEPARTMENTS];
      const matched = allDepts.find(
        (d) =>
          doDepartmentsMatch(user.department, d.id) ||
          doDepartmentsMatch(user.department, d.name) ||
          doDepartmentsMatch(user.department, d.code)
      );
      if (matched) return matched.id;
    }
    return UG_DEPARTMENTS[0].id;
  });

  // Keep selectedDeptId and category synced whenever the user object is fetched or updated
  useEffect(() => {
    if (user?.department) {
      const allDepts = [...UG_DEPARTMENTS, ...PG_DEPARTMENTS];
      const matched = allDepts.find(
        (d) =>
          doDepartmentsMatch(user.department, d.id) ||
          doDepartmentsMatch(user.department, d.name) ||
          doDepartmentsMatch(user.department, d.code)
      );
      if (matched) {
        setSelectedDeptId(matched.id);
        setCategory(isPgDept(matched.id) ? 'pg' : 'ug');
      }
    }
  }, [user?.department]);

  const availableDepts = category === 'pg' ? PG_DEPARTMENTS : UG_DEPARTMENTS;
  const myDept = availableDepts.find((d) => d.id === selectedDeptId) || availableDepts[0];

  const isMyDepartment =
    user?.role === 'admin' ||
    doDepartmentsMatch(user?.department, myDept.id) ||
    doDepartmentsMatch(user?.department, myDept.name) ||
    doDepartmentsMatch(user?.department, myDept.code);

  const handleDepartmentChange = (newDeptId) => {
    setSelectedDeptId(newDeptId);
    setCategory(isPgDept(newDeptId) ? 'pg' : 'ug');
    // If the HOD navigates to another department while on faculty approvals, switch to submissions
    if (activeTab === 'faculty' && !doDepartmentsMatch(user?.department, newDeptId)) {
      setActiveTab('submissions');
    }
  };

  const handleFacultyTabClick = () => {
    setActiveTab('faculty');
    // Always focus the view on the HOD's own department when viewing faculty approvals
    if (user?.department) {
      const allDepts = [...UG_DEPARTMENTS, ...PG_DEPARTMENTS];
      const matched = allDepts.find(
        (d) =>
          doDepartmentsMatch(user.department, d.id) ||
          doDepartmentsMatch(user.department, d.name) ||
          doDepartmentsMatch(user.department, d.code)
      );
      if (matched && matched.id !== selectedDeptId) {
        setSelectedDeptId(matched.id);
        setCategory(isPgDept(matched.id) ? 'pg' : 'ug');
      }
    }
  };

  const [selectedYear, setSelectedYear] = useState(3);
  const [selectedSem, setSelectedSem] = useState('all');
  const [selectedScheme, setSelectedScheme] = useState(SCHEMES[0]?.id || '2022');
  const [activeTab, setActiveTab] = useState('submissions'); // 'submissions' | 'precontent' | 'merged'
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
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  // Direct PDF download helper using user auth session (for CSE archived scans)
  const handleDownloadPdf = async (e, url, filename) => {
    if (e && e.preventDefault) e.preventDefault();
    setDownloadingPdf(true);
    setError('');
    setMessage('');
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
      setError(err.message || 'Failed to download PDF.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  // Generate Year-Wise PDF for ANY department: prepares Tab 3 with full year curriculum
  const handleYearPdfAction = (e, yr) => {
    if (e && e.preventDefault) e.preventDefault();
    setError('');
    setSelectedYear(yr);
    setSelectedSem('all');
    setActiveTab('merged');
    setMessage(`Consolidated Year ${yr} Syllabus Book prepared for ${myDept.name}. Click "Print / Save Book as PDF" below to generate your official PDF.`);
    setTimeout(() => {
      window.scrollTo({ top: 350, behavior: 'smooth' });
    }, 100);
  };

  // Generate Semester-Wise PDF for ANY department: prepares Tab 3 with that semester's curriculum
  const handleSemPdfAction = (e, semNum) => {
    if (e && e.preventDefault) e.preventDefault();
    setError('');
    setSelectedSem(String(semNum));
    const mappedYr = SEMESTER_YEAR_MAP[Number(semNum)];
    if (mappedYr) setSelectedYear(mappedYr);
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
      const primarySem = selectedSem === 'all' ? (YEAR_SEMESTER_MAP[selectedYear]?.[0] || 5) : Number(selectedSem);
      const [subsRes, bookRes, facReqRes, facAppRes] = await Promise.all([
        fetch(
          `${API_URL}/syllabus/hod/submissions?department=${myDept.id}&year=${selectedYear}&semester=${selectedSem}&schemeId=${selectedScheme}&category=${category}`,
          { headers: authHeader }
        ),
        fetch(
          `${API_URL}/syllabus/hod/department-book?department=${myDept.id}&semester=${primarySem}&schemeId=${selectedScheme}&category=${category}`,
          { headers: authHeader }
        ),
        fetch(`${API_URL}/syllabus/hod/faculty-requests`, { headers: authHeader }),
        fetch(`${API_URL}/syllabus/hod/approved-faculty`, { headers: authHeader }),
      ]);

      if (subsRes.ok) {
        const subsData = await subsRes.json();
        setSubmissions(subsData);
      }
      if (bookRes.ok) {
        const bookData = await bookRes.json();
        const actualBook = bookData?.book || (bookData?._id ? bookData : null);
        setCurrentBook(actualBook);
        if (actualBook?.preContent) {
          setPreContent((prev) => ({ ...prev, ...actualBook.preContent }));
        }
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

  useEffect(() => {
    loadDepartmentData();
  }, [category, selectedYear, selectedSem, selectedScheme, myDept.id]);

  // Handle Review (Approve or Reject course)
  const handleReviewSubmission = async (action) => {
    if (!reviewModalCourse) return;
    const isCourseMyDept =
      user?.role === 'admin' ||
      doDepartmentsMatch(user?.department, reviewModalCourse.department) ||
      doDepartmentsMatch(user?.department, reviewModalCourse.departmentName) ||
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
  const handleMergeBook = async () => {
    if (!isMyDepartment) {
      setError(`Permission denied: Only the ${myDept.name} HOD can compile this syllabus book.`);
      return;
    }
    setMerging(true);
    setError('');
    setMessage('');
    try {
      const schemeObj = SCHEMES.find((s) => s.id === selectedScheme) || SCHEMES[0];
      const primarySem = selectedSem === 'all' ? (YEAR_SEMESTER_MAP[selectedYear]?.[0] || 5) : Number(selectedSem);
      const res = await fetch(`${API_URL}/syllabus/hod/merge-book`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          category,
          department: myDept.id,
          departmentName: myDept.name,
          scheme: schemeObj.label,
          schemeId: selectedScheme,
          year: selectedYear,
          semester: primarySem,
          preContent,
          selectedCodes: selectedCourseCodes,
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Merge failed.');

      setCurrentBook(data.book);
      setMessage(data.message);
      setActiveTab('merged');
    } catch (err) {
      setError(err.message);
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
              {myDept.degree} • {myDept.code}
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
            Review faculty syllabi, attach department pre-content, and merge into complete semester and year syllabus books.
          </p>
        </div>

        {/* Programme, Department, Year, Semester & Scheme Controls */}
        <div className="flex flex-wrap items-center gap-3">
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
                  doDepartmentsMatch(user?.department, d.id) ||
                  doDepartmentsMatch(user?.department, d.name) ||
                  doDepartmentsMatch(user?.department, d.code);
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

          <button
            onClick={loadDepartmentData}
            title="Refresh"
            className="p-2.5 mt-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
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

        <button
          onClick={() => { setError(''); setActiveTab('precontent'); }}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${activeTab === 'precontent' ? 'bg-orange-600 text-white shadow' : 'text-slate-600 hover:text-slate-900'
            }`}
        >
          <FileText className="w-4 h-4" />
          <span>2. Department Pre-Content</span>
        </button>

        <button
          onClick={() => { setError(''); setActiveTab('merged'); }}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${activeTab === 'merged' ? 'bg-orange-600 text-white shadow' : 'text-slate-600 hover:text-slate-900'
            }`}
        >
          <BookmarkCheck className="w-4 h-4" />
          <span>3. Merged Syllabus Book</span>
        </button>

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
      </div>

      {/* TAB 1: FACULTY SUBMISSIONS TABLE */}
      {activeTab === 'submissions' && (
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

              {/* For CSE only: Archived static scan download */}
              {myDept.id === 'cse' && (
                <a
                  href={`${API_URL}/syllabus/export-year-pdf?year=${selectedYear}&department=cse&courseCodes=${selectedCourseCodes.join(',')}${token ? `&token=${encodeURIComponent(token)}` : ''}`}
                  onClick={(e) =>
                    handleDownloadPdf(
                      e,
                      `${API_URL}/syllabus/export-year-pdf?year=${selectedYear}&department=cse&courseCodes=${selectedCourseCodes.join(',')}${token ? `&token=${encodeURIComponent(token)}` : ''}`,
                      `SDMCET_CSE_Year_${selectedYear}_Official_Syllabus.pdf`
                    )
                  }
                  download={`SDMCET_CSE_Year_${selectedYear}_Official_Syllabus.pdf`}
                  className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl border border-slate-200 flex items-center gap-1.5 transition-all cursor-pointer"
                  title="Download archived static CSE AY 2026-27 master scan"
                >
                  <Download className="w-3.5 h-3.5 text-slate-500" />
                  <span>Archived Master PDF</span>
                </a>
              )}

              {approvedCount > 0 && (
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
                  <span>{merging ? 'Compiling...' : `Compile Book (${selectedCourseCodes.length})`}</span>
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

                    {myDept.id === 'cse' && (
                      <a
                        href={`${API_URL}/syllabus/export-book-pdf?semester=${semNum}&department=cse&courseCodes=${semSelectedCodes.join(',')}${token ? `&token=${encodeURIComponent(token)}` : ''}`}
                        onClick={(e) =>
                          handleDownloadPdf(
                            e,
                            `${API_URL}/syllabus/export-book-pdf?semester=${semNum}&department=cse&courseCodes=${semSelectedCodes.join(',')}${token ? `&token=${encodeURIComponent(token)}` : ''}`,
                            `SDMCET_CSE_Sem_${semNum}_Official_Syllabus.pdf`
                          )
                        }
                        download={`SDMCET_CSE_Sem_${semNum}_Official_Syllabus.pdf`}
                        className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold rounded-xl border border-slate-200 flex items-center gap-1 transition-all cursor-pointer"
                        title="Download archived static CSE AY 2026-27 master scan for this semester"
                      >
                        <Download className="w-3 h-3 text-slate-500" />
                        <span>Master PDF</span>
                      </a>
                    )}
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
                              <td className="p-4">
                                {sub.status === 'approved_by_hod' && (
                                  <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                    Approved by HOD
                                  </span>
                                )}
                                {sub.status === 'submitted_to_hod' && (
                                  <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                                    Awaiting Review
                                  </span>
                                )}
                                {sub.status === 'revision_requested' && (
                                  <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                                    Revision Requested
                                  </span>
                                )}
                                {sub.status === 'draft' && (
                                  <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                                    Draft
                                  </span>
                                )}
                              </td>
                              <td className="p-4 text-right space-x-2">
                                {myDept.id === 'cse' ? (
                                  <a
                                    href={`${API_URL}/syllabus/export-course-pdf/${sub.courseCode}?${token ? `token=${encodeURIComponent(token)}` : ''}`}
                                    onClick={(e) =>
                                      handleDownloadPdf(
                                        e,
                                        `${API_URL}/syllabus/export-course-pdf/${sub.courseCode}?${token ? `token=${encodeURIComponent(token)}` : ''}`,
                                        `${sub.courseCode}_Official_Syllabus.pdf`
                                      )
                                    }
                                    download={`${sub.courseCode}_Official_Syllabus.pdf`}
                                    className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                                    title="Download Official Course Vector PDF"
                                  >
                                    <Download className="w-3.5 h-3.5 text-orange-600" />
                                    <span>PDF</span>
                                  </a>
                                ) : (
                                  <a
                                    href={`/syllabus/${category}/${myDept.id}/${sub.semester}/${sub.schemeId || selectedScheme}/${sub._id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                                    title="Open Course Syllabus Studio to Preview & Print PDF"
                                  >
                                    <Printer className="w-3.5 h-3.5 text-orange-600" />
                                    <span>Print PDF</span>
                                  </a>
                                )}
                                {(() => {
                                  const isCourseMyDept =
                                    user?.role === 'admin' ||
                                    doDepartmentsMatch(user?.department, sub.department) ||
                                    doDepartmentsMatch(user?.department, sub.departmentName) ||
                                    isMyDepartment;

                                  if (isCourseMyDept) {
                                    return (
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
                                    );
                                  }

                                  return (
                                    <button
                                      type="button"
                                      disabled
                                      className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-400 text-xs font-bold inline-flex items-center gap-1.5 border border-slate-200 cursor-not-allowed opacity-60"
                                      title={`Disabled: Only the ${sub.departmentName || myDept.name} HOD can review, approve, or reject this subject.`}
                                    >
                                      <Lock className="w-3.5 h-3.5 text-slate-400" />
                                      <span>Review & Action (Disabled)</span>
                                    </button>
                                  );
                                })()}
                              </td>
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
        </div>
      )}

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
