
import React, { useEffect, useState, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Plus, Edit3, Trash2, Eye, BookOpen, AlertCircle } from 'lucide-react';
import { UG_DEPARTMENTS, PG_DEPARTMENTS, getAnyDepartmentById } from '../data/departments';
import { SCHEMES, SEMESTER_COUNT } from '../data/schemes';
import { useAuth } from '../context/AuthContext';
import { API_URL } from '../api';
import { doDepartmentsMatch } from '../utils/deptHelper';

function formatUpdateDate(dateStr) {
  if (!dateStr) return 'Recently';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return 'Recently';
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const month = monthNames[d.getMonth()];
  const day = d.getDate();
  const year = d.getFullYear();
  let hours = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return `${month} ${day}, ${year}, ${hours}:${minutes} ${ampm}`;
}

export default function SchemeCourses() {
  const { category, deptId, sem, schemeId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const type = category === 'pg' ? 'pg' : 'ug';
  const currentDept =
    (type === 'pg' ? PG_DEPARTMENTS : UG_DEPARTMENTS).find((d) => d.id === deptId) ||
    (type === 'ug' ? getAnyDepartmentById(deptId) : null);
  const scheme = SCHEMES.find((s) => s.id === schemeId);
  const semNum = Number(sem);

  const [courses, setCourses] = useState([]);
  const [assignedCourses, setAssignedCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const fetchCourses = useCallback(async () => {
    if (!currentDept || !scheme) return;
    setLoading(true);
    setError('');

    try {
      const token = localStorage.getItem('token');
      const isFaculty = user?.role === 'faculty';
      const [res, assignRes] = await Promise.all([
        fetch(
          `${API_URL}/syllabus/scheme-courses?category=${type}&deptId=${currentDept.id}&sem=${semNum}&schemeId=${scheme.id}`,
          {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          }
        ),
        isFaculty && token
          ? fetch(`${API_URL}/syllabus/my-assignments`, {
            headers: { Authorization: `Bearer ${token}` },
          }).catch(() => null)
          : Promise.resolve(null),
      ]);

      let serverCourses = [];
      if (res.ok) {
        serverCourses = await res.json();
      }

      if (assignRes && assignRes.ok) {
        const allAssigned = await assignRes.json();
        const matchingAssigned = (Array.isArray(allAssigned) ? allAssigned : []).filter((a) => {
          if (a.category !== type) return false;
          if (Number(a.semester) !== semNum) return false;
          if (a.schemeId && a.schemeId !== scheme.id) return false;
          return (
            doDepartmentsMatch(a.department, currentDept.id) ||
            doDepartmentsMatch(a.department, currentDept.name) ||
            doDepartmentsMatch(a.departmentName, currentDept.name)
          );
        });
        setAssignedCourses(matchingAssigned);
      } else {
        setAssignedCourses([]);
      }

      // Merge with local drafts if any exist
      const localKeyPrefix = `syllabus-course:${type}:${currentDept.id}:${semNum}:${scheme.id}:`;
      const localCourses = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith(localKeyPrefix)) {
          try {
            const data = JSON.parse(localStorage.getItem(key));
            if (data && data._id) {
              localCourses.push(data);
            }
          } catch {
            /* ignore parse error */
          }
        }
      }

      // Check legacy single-course draft
      const legacyKey = `syllabus-draft:${user?.id || 'anon'}:${type}:${currentDept.id}:${semNum}:${scheme.id}`;
      try {
        const legacyData = JSON.parse(localStorage.getItem(legacyKey));
        if (legacyData && (legacyData.code || legacyData.title)) {
          const exists = serverCourses.some((c) => c.courseCode === legacyData.code) ||
            localCourses.some((c) => c.courseCode === legacyData.code);
          if (!exists) {
            localCourses.push({
              _id: 'draft-legacy',
              courseCode: legacyData.code || 'DRAFT',
              courseTitle: legacyData.title || 'Untitled Course Draft',
              facultyName: user?.name || 'Faculty',
              facultyEmail: user?.email || '',
              facultyId: user?.id || user?._id,
              syllabusData: legacyData,
              updatedAt: new Date().toISOString(),
              status: 'draft',
              isLocal: true,
            });
          }
        }
      } catch {
        /* ignore */
      }

      // Deduplicate by _id and courseCode
      const mergedMap = new Map();
      serverCourses.forEach((c) => mergedMap.set(c._id, c));
      localCourses.forEach((c) => {
        if (!mergedMap.has(c._id)) {
          mergedMap.set(c._id, c);
        }
      });

      const combined = Array.from(mergedMap.values()).sort(
        (a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0)
      );

      setCourses(combined);
    } catch (err) {
      console.error('Error loading courses:', err);
      setError('Unable to reach server. Showing available local drafts.');
    } finally {
      setLoading(false);
    }
  }, [type, currentDept, scheme, semNum, user]);

  useEffect(() => {
    fetchCourses();
  }, [fetchCourses]);

  const handleDelete = async (courseId, code) => {
    if (!window.confirm(`Are you sure you want to delete course ${code || ''}?`)) {
      return;
    }

    try {
      const token = localStorage.getItem('token');
      if (token && !courseId.startsWith('draft-')) {
        const res = await fetch(`${API_URL}/syllabus/course/${courseId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          const data = await res.json();
          throw new Error(data.message || 'Failed to delete');
        }
      }

      // Remove from local storage
      const localKeyPrefix = `syllabus-course:${type}:${currentDept.id}:${semNum}:${scheme.id}:`;
      localStorage.removeItem(`${localKeyPrefix}${courseId}`);
      if (courseId === 'draft-legacy') {
        const legacyKey = `syllabus-draft:${user?.id || 'anon'}:${type}:${currentDept.id}:${semNum}:${scheme.id}`;
        localStorage.removeItem(legacyKey);
      }

      setCourses((prev) => prev.filter((c) => c._id !== courseId));
      setMessage('Course syllabus deleted successfully.');
      setTimeout(() => setMessage(''), 3000);
    } catch (err) {
      alert(err.message || 'Error deleting course');
    }
  };

  if (!currentDept) {
    return (
      <div className="max-w-xl mx-auto bg-slate-900/85 backdrop-blur-xl border border-white/20 rounded-3xl p-8 text-white shadow-2xl">
        <h1 className="text-xl font-bold">Department not found</h1>
        <Link to="/home" className="inline-flex items-center gap-2 mt-4 text-orange-400 hover:underline text-sm font-semibold">
          <ArrowLeft className="w-4 h-4" /> Back to home
        </Link>
      </div>
    );
  }

  if (!scheme) {
    return (
      <div className="max-w-xl mx-auto bg-slate-900/85 backdrop-blur-xl border border-white/20 rounded-3xl p-8 text-white shadow-2xl">
        <h1 className="text-xl font-bold">Scheme not found</h1>
        <Link to={`/${category}/${currentDept.id}`} className="inline-flex items-center gap-2 mt-4 text-orange-400 hover:underline text-sm font-semibold">
          <ArrowLeft className="w-4 h-4" /> Back to semesters
        </Link>
      </div>
    );
  }

  const isFacultyRole = user?.role === 'faculty';
  const assignedCodesSet = new Set(
    assignedCourses.map((a) => String(a.courseCode || '').trim().toUpperCase())
  );
  const userObjId = user?.id || user?._id;
  const unstartedAssignedRows = isFacultyRole
    ? assignedCourses
      .filter((a) => {
        if (a.submissionId) return false;
        const codeUpper = String(a.courseCode || '').trim().toUpperCase();
        const aBranch = String(a.targetBranch || '').trim().toLowerCase();
        return !courses.some((c) => {
          if (c.assignmentId && String(c.assignmentId) === String(a._id)) return true;
          const facId = c.facultyId?._id || c.facultyId;
          const ownedByMe =
            (facId && String(facId) === String(userObjId)) ||
            (c.facultyEmail && user?.email && c.facultyEmail.toLowerCase() === user.email.toLowerCase());
          const cBranch = String(c.targetBranch || '').trim().toLowerCase();
          return ownedByMe && String(c.courseCode || '').trim().toUpperCase() === codeUpper && cBranch === aBranch;
        });
      })
      .map((a) => ({
        _id: `assigned-${a._id}`,
        assignmentId: a._id,
        courseCode: a.courseCode,
        courseTitle: a.courseTitle,
        targetBranch: a.targetBranch || '',
        targetBranchName: a.targetBranchName || '',
        facultyId: userObjId,
        facultyName: user?.name || a.facultyName,
        facultyEmail: user?.email || a.facultyEmail,
        assignedByName: a.assignedByName,
        updatedAt: a.createdAt,
        status: 'not_started',
        isUnstartedAssignment: true,
      }))
    : [];
  const displayCourses = [...unstartedAssignedRows, ...courses];

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-20">
      {/* Top back navigation */}
      <div>
        <Link
          to={`/${category}/${currentDept.id}/semester/${semNum}`}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-200 bg-white/10 hover:bg-white/20 border border-white/20 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to schemes
        </Link>
      </div>

      {/* Header bar matching user's screenshot */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-white tracking-tight">Courses</h1>
          <p className="text-sm text-slate-300 mt-1">
            {currentDept.name} • Semester {semNum} • {scheme.label}
          </p>
        </div>

        {isFacultyRole ? (
          <div className="px-4 py-2 rounded-xl bg-white/10 border border-white/20 text-slate-200 text-xs font-semibold shrink-0">
            Subjects are assigned by your HOD
          </div>
        ) : (
          <button
            type="button"
            onClick={() => navigate(`/syllabus/${category}/${deptId}/${semNum}/${schemeId}/new`)}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-sm font-bold shadow-md transition-all cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add course
          </button>
        )}
      </div>

      {message && (
        <div className="p-3.5 bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 rounded-2xl text-xs flex items-center gap-2">
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 bg-amber-500/20 border border-amber-400/40 text-amber-200 rounded-2xl text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Courses list */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="bg-white/90 rounded-2xl p-5 border border-slate-200 animate-pulse h-20" />
          ))}
        </div>
      ) : displayCourses.length === 0 ? (
        <div className="bg-white/95 rounded-3xl p-10 border border-slate-200 shadow-xl text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center shadow-inner">
            <BookOpen className="w-7 h-7" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">No courses added yet</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              There are no syllabus copies submitted for {currentDept.name}, Semester {semNum} ({scheme.label}) yet.
              {!isFacultyRole && ' Click below to author the first course syllabus.'}
            </p>
          </div>
          {isFacultyRole ? (
            <div className="inline-flex items-center px-4 py-2 rounded-xl bg-slate-100 text-slate-600 text-xs font-semibold">
              Subjects are assigned by your HOD
            </div>
          ) : (
            <button
              type="button"
              onClick={() => navigate(`/syllabus/${category}/${deptId}/${semNum}/${schemeId}/new`)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold shadow-md transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add course
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {displayCourses.map((c) => {
            const facultyObjId = c.facultyId?._id || c.facultyId;
            const isOwner =
              (facultyObjId && String(facultyObjId) === String(userObjId)) ||
              (c.facultyEmail && user?.email && c.facultyEmail.toLowerCase() === user.email.toLowerCase()) ||
              c.isLocal ||
              user?.role === 'admin';

            const isAssignedToYou =
              isFacultyRole &&
              (c.isUnstartedAssignment ||
                (isOwner && assignedCodesSet.has(String(c.courseCode || '').trim().toUpperCase())));

            const authorName = c.facultyName || c.facultyId?.name || (isOwner ? user?.name : 'Faculty');

            const targetBranchLabel = c.targetBranchName || (c.targetBranch ? String(c.targetBranch).toUpperCase() : '');

            return (
              <div
                key={c._id}
                className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm hover:shadow-md transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-slate-800 text-sm">
                      {c.courseCode}
                    </span>
                    <span className="font-bold text-slate-900 text-base">
                      {c.courseTitle}
                    </span>
                    {targetBranchLabel && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                        Branch: {targetBranchLabel}
                      </span>
                    )}
                    {isAssignedToYou && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                        Assigned to you
                      </span>
                    )}
                    {isOwner && !c.isUnstartedAssignment && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-orange-50 text-orange-600 border border-orange-200/80">
                        Yours
                      </span>
                    )}
                    {c.isUnstartedAssignment && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                        Not started
                      </span>
                    )}
                    {c.status === 'submitted_to_hod' && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                        ⏳ Submitted to HOD
                      </span>
                    )}
                    {c.status === 'approved_by_hod' && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                        ✓ Approved by HOD
                      </span>
                    )}
                    {c.status === 'revision_requested' && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                        ⚠ Revision Requested
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {c.isUnstartedAssignment
                      ? `Assigned by ${c.assignedByName || 'HOD'} • Assigned ${formatUpdateDate(c.updatedAt)}`
                      : `By ${authorName} • Updated ${formatUpdateDate(c.updatedAt)}`}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {c.isUnstartedAssignment ? (
                    <button
                      type="button"
                      onClick={() => {
                        const q = new URLSearchParams({ code: c.courseCode || '' });
                        if (c.targetBranch) q.set('branch', c.targetBranch);
                        if (c.assignmentId) q.set('assignmentId', c.assignmentId);
                        navigate(`/syllabus/${category}/${deptId}/${semNum}/${schemeId}/new?${q.toString()}`);
                      }}
                      className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Start
                    </button>
                  ) : isOwner && !(isFacultyRole && c.status === 'approved_by_hod') ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          navigate(`/syllabus/${category}/${deptId}/${semNum}/${schemeId}/${c._id}`)
                        }
                        className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(c._id, c.courseCode)}
                        title="Delete syllabus"
                        className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`/syllabus/${category}/${deptId}/${semNum}/${schemeId}/${c._id}?mode=view`)
                      }
                      className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      View
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
