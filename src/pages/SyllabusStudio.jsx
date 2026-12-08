import React, { useEffect, useRef, useState } from 'react';
import { useParams, Link, useSearchParams, useNavigate } from 'react-router-dom';
import { UG_DEPARTMENTS, PG_DEPARTMENTS, getAnyDepartmentById, isTeachingDepartment } from '../data/departments';
import { SCHEMES, SEMESTER_COUNT } from '../data/schemes';
import { useAuth } from '../context/AuthContext';
import {
  createBlankSyllabus,
  parseRawSyllabusText,
  calculatePoPsoAverages,
  semesterLabel,
  yearLabel,
} from '../services/syllabusParser';
import SyllabusEditor from '../components/SyllabusEditor';
import SyllabusDocument from '../components/SyllabusDocument';
import {
  Printer, ArrowLeft, Eye, Edit3,
  Upload, Image, CheckCircle2, RotateCcw,
  Send, Save, AlertCircle, Clock, Lock,
  AlignLeft, AlignCenter, AlignRight, AlignJustify,
  Type, Sliders, Bold, Download,
} from 'lucide-react';
import { API_URL } from '../api';
import { BOS_DEFAULT_FORMATTING } from '../constants/bosFormatting';
import { doDepartmentsMatch } from '../utils/deptHelper';
import {
  isScheme2026,
  createBlankSyllabus2026,
  calculatePoAverages2026,
  validateCourse2026,
  parseLtpsl2026,
  applyAssignmentPrescriptions,
  mergeImportedSyllabusContent,
  normalizeImportTextForParser,
  validateImportedSubject,
  detectCourseCodeFromFilename,
} from '../constants/schemeConfigs';

// Drafts are kept in this browser so a refresh does not lose work.
const loadDraft = (key) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};
const saveDraft = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: editing still works, it just will not persist */
  }
};

function NotFound({ message }) {
  return (
    <div className="max-w-xl mx-auto bg-slate-900/85 backdrop-blur-xl border border-white/20 rounded-3xl p-8 text-white shadow-2xl">
      <h1 className="text-xl font-bold">Selection not found</h1>
      <p className="text-sm text-slate-300 mt-1">{message}</p>
      <Link to="/home" className="inline-flex items-center gap-2 mt-6 text-sm font-semibold text-orange-400 hover:underline">
        <ArrowLeft className="w-4 h-4" /> Back to home
      </Link>
    </div>
  );
}

// The Syllabus Studio (the editor page from the reference project)
function Studio({
  type,
  currentDept,
  sem,
  scheme,
  storageKey,
  courseId,
  readOnlyMode,
  assignedCodeParam,
  branchParam = '',
  previewTitleParam = '',
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const is2026 = isScheme2026(scheme.id);
  const effectiveBranchId =
    branchParam ||
    (readOnlyMode &&
      user?.role === 'hod' &&
      user?.department &&
      !isTeachingDepartment(user.department)
      ? user.department
      : '');

  const makeBlank = () => {
    const base = createBlankSyllabus({
      department: currentDept.name,
      semester: semesterLabel(sem, currentDept.degree),
      scheme: scheme.label,
    });
    return is2026 ? createBlankSyllabus2026(base) : base;
  };

  const hydrateLoadedCourse = (raw) => {
    if (!raw || !is2026) return raw;
    const ltpsl = parseLtpsl2026(raw);
    return {
      ...raw,
      schemeId: '2026',
      lectureHours: ltpsl.l,
      tutorialHours: ltpsl.t,
      practicalHours: ltpsl.p,
      selfLearningHours: ltpsl.sl,
      totalHours: ltpsl.total,
      ltpsl: ltpsl.ltpsl,
      ltp: ltpsl.parenLtpsl,
      contactHours: ltpsl.total,
      poPsoMapping: calculatePoAverages2026(raw.cos || []),
    };
  };

  // Starts blank (or with the saved draft) — 100% user provided
  const [course, setCourse] = useState(() =>
    courseId === 'new' ? makeBlank() : hydrateLoadedCourse(loadDraft(storageKey)) || makeBlank()
  );
  const [formatting, setFormatting] = useState(BOS_DEFAULT_FORMATTING);
  const [activeTab, setActiveTab] = useState(readOnlyMode ? 'preview' : 'edit'); // 'edit', 'upload', 'preview'
  const [rawText, setRawText] = useState('');
  const [feedback, setFeedback] = useState('');
  const [saveError, setSaveError] = useState('');
  const [submissionStatus, setSubmissionStatus] = useState('draft');
  const [hodRemarks, setHodRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [isReadOnly, setIsReadOnly] = useState(readOnlyMode);
  const [authorInfo, setAuthorInfo] = useState('');
  const [submissionMeta, setSubmissionMeta] = useState(null);
  const [hodPreviewSaving, setHodPreviewSaving] = useState(false);
  const [hodPreviewError, setHodPreviewError] = useState('');
  const [importWarning, setImportWarning] = useState('');
  const [importError, setImportError] = useState('');
  const [facultyAssignments, setFacultyAssignments] = useState([]);
  const [loadedSubmissionCode, setLoadedSubmissionCode] = useState('');
  const [lockedAssignment, setLockedAssignment] = useState(null);
  const facultyAssignmentsRef = useRef([]);
  const appliedAssignmentKeyRef = useRef('');
  const editorWrapperRef = useRef(null);
  const feedbackTimer = useRef(null);

  const isRealSubmission = Boolean(
    courseId && courseId !== 'new' && courseId !== 'default' && !courseId.startsWith('draft-')
  );
  const isCommonBshSubject = Boolean(
    isTeachingDepartment(currentDept.id) ||
    submissionMeta?.isCommon ||
    isTeachingDepartment(submissionMeta?.ownerDepartment || submissionMeta?.department)
  );
  const canHodEditCommonInPreview = Boolean(
    user?.role === 'hod' && isRealSubmission && isCommonBshSubject
  );

  const setCourseLocked = (updater) => {
    setCourse((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (!lockedAssignment) return next;
      return {
        ...next,
        code: lockedAssignment.courseCode,
        title: lockedAssignment.courseTitle,
      };
    });
  };

  useEffect(() => {
    if (!isReadOnly && !(user?.role === 'faculty' && submissionStatus === 'approved_by_hod')) {
      saveDraft(storageKey, course);
    }
  }, [storageKey, course, isReadOnly, user?.role, submissionStatus]);

  useEffect(() => () => clearTimeout(feedbackTimer.current), []);

  const findMatchingAssignment = (list, lookupCode) => {
    if (!Array.isArray(list) || list.length === 0) return null;
    if (isRealSubmission) {
      const bySubId = list.find(
        (a) => a.submissionId && String(a.submissionId) === String(courseId)
      );
      if (bySubId) return bySubId;
    }
    const cleanCode = String(lookupCode || '').trim().toUpperCase();
    if (!cleanCode) return null;
    return (
      list.find(
        (a) =>
          String(a.courseCode || '').trim().toUpperCase() === cleanCode &&
          Number(a.semester) === Number(sem) &&
          a.category === type &&
          (!a.schemeId || a.schemeId === scheme.id) &&
          (doDepartmentsMatch(a.department, currentDept.id) ||
            doDepartmentsMatch(a.department, currentDept.name))
      ) ||
      list.find((a) => String(a.courseCode || '').trim().toUpperCase() === cleanCode) ||
      null
    );
  };

  // Sync draft / submission with backend
  useEffect(() => {
    const token = localStorage.getItem('token');
    const userObjId = user?.id || user?._id;

    if (courseId && courseId !== 'new' && courseId !== 'default') {
      const endpoint = courseId.startsWith('draft-')
        ? null
        : `${API_URL}/syllabus/submission/${courseId}${effectiveBranchId ? `?branch=${encodeURIComponent(effectiveBranchId)}` : ''}`;

      if (endpoint && token) {
        fetch(endpoint, { headers: { Authorization: `Bearer ${token}` } })
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (data && data.syllabusData) {
              let loaded = hydrateLoadedCourse(data.syllabusData);
              if (readOnlyMode && (effectiveBranchId || assignedCodeParam || previewTitleParam)) {
                const variant =
                  effectiveBranchId && Array.isArray(data.branchVariants)
                    ? data.branchVariants.find((v) =>
                      doDepartmentsMatch(v.departmentId, effectiveBranchId)
                    )
                    : null;
                const resolvedCode =
                  (variant && variant.courseCode) ||
                  assignedCodeParam ||
                  data.courseCode ||
                  loaded.code;
                const resolvedTitle =
                  (variant && variant.courseTitle) ||
                  previewTitleParam ||
                  data.courseTitle ||
                  loaded.title;
                loaded = { ...loaded, code: resolvedCode, title: resolvedTitle };
              }
              const facultyObjId = data.facultyId?._id || data.facultyId;
              const isOwner =
                (facultyObjId && String(facultyObjId) === String(userObjId)) ||
                (data.facultyEmail && user?.email && data.facultyEmail.toLowerCase() === user.email.toLowerCase()) ||
                data.isLocal ||
                user?.role === 'admin';
              const isApprovedFaculty = user?.role === 'faculty' && data.status === 'approved_by_hod';
              const willBeReadOnly = !isOwner || readOnlyMode || isApprovedFaculty;
              const submissionCode = String(data.courseCode || loaded.code || '').trim().toUpperCase();
              setLoadedSubmissionCode(submissionCode);

              if (!willBeReadOnly && user?.role === 'faculty') {
                const existingMatch = findMatchingAssignment(
                  facultyAssignmentsRef.current,
                  assignedCodeParam || submissionCode
                );
                if (existingMatch) {
                  loaded = applyAssignmentPrescriptions(loaded, existingMatch, is2026);
                  appliedAssignmentKeyRef.current = `${courseId}:${existingMatch._id || existingMatch.courseCode}`;
                }
              }

              setCourse(loaded);
              setSubmissionStatus(data.status);
              setHodRemarks(data.hodRemarks || '');
              setSubmissionMeta({
                isCommon: Boolean(data.isCommon),
                ownerDepartment: data.ownerDepartment || '',
                department: data.department || '',
              });
              if (willBeReadOnly) {
                setIsReadOnly(true);
                setActiveTab('preview');
              }
              setAuthorInfo(data.facultyName || data.facultyId?.name || 'Faculty');
            }
          })
          .catch(() => { });
      } else {
        const localKey = `syllabus-course:${type}:${currentDept.id}:${sem}:${scheme.id}:${courseId}`;
        try {
          const local = JSON.parse(localStorage.getItem(localKey));
          if (local && local.syllabusData) {
            setLoadedSubmissionCode(String(local.syllabusData.code || '').trim().toUpperCase());
            setCourse(hydrateLoadedCourse(local.syllabusData));
            setSubmissionStatus(local.status || 'draft');
            setHodRemarks(local.hodRemarks || '');
          }
        } catch { }
      }
    } else if (courseId !== 'new') {
      if (!token) return;
      fetch(
        `${API_URL}/syllabus/get-course?category=${type}&deptId=${currentDept.id}&sem=${sem}&schemeId=${scheme.id}`,
        { headers: { Authorization: `Bearer ${token}` } }
      )
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data && data.syllabusData) {
            setLoadedSubmissionCode(
              String(data.courseCode || data.syllabusData.code || '').trim().toUpperCase()
            );
            setCourse(hydrateLoadedCourse(data.syllabusData));
            setSubmissionStatus(data.status);
            setHodRemarks(data.hodRemarks || '');
            if (user?.role === 'faculty' && data.status === 'approved_by_hod') {
              setIsReadOnly(true);
              setActiveTab('preview');
            }
          }
        })
        .catch(() => { });
    }
  }, [type, currentDept.id, sem, scheme.id, courseId, readOnlyMode, user, effectiveBranchId, assignedCodeParam, previewTitleParam]);

  const flash = (msg, ms = 3500) => {
    setFeedback(msg);
    clearTimeout(feedbackTimer.current);
    feedbackTimer.current = setTimeout(() => setFeedback(''), ms);
  };

  // Lock approved syllabi into read-only preview for faculty and redirect direct edit URLs to ?mode=view
  useEffect(() => {
    const approvedFacultyLock =
      user?.role === 'faculty' && submissionStatus === 'approved_by_hod';
    if (approvedFacultyLock) {
      if (!isReadOnly) setIsReadOnly(true);
      if (activeTab !== 'preview') setActiveTab('preview');
      if (searchParams.get('mode') !== 'view') {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.set('mode', 'view');
        setSearchParams(nextParams, { replace: true });
      }
      return;
    }
    if (isReadOnly && activeTab !== 'preview') {
      setActiveTab('preview');
    }
  }, [user?.role, submissionStatus, isReadOnly, activeTab, searchParams, setSearchParams]);

  // Fetch faculty's HOD assignments once per user session
  useEffect(() => {
    if (user?.role !== 'faculty') {
      facultyAssignmentsRef.current = [];
      setFacultyAssignments([]);
      setLockedAssignment(null);
      return;
    }
    const token = localStorage.getItem('token');
    if (!token) return;

    let cancelled = false;
    fetch(`${API_URL}/syllabus/my-assignments`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : []))
      .then((list) => {
        if (cancelled || !Array.isArray(list)) return;
        facultyAssignmentsRef.current = list;
        setFacultyAssignments(list);
      })
      .catch(() => { });

    return () => {
      cancelled = true;
    };
  }, [user?.role, user?.id, user?._id]);

  // Resolve and apply matching HOD assignment (for both new?code=... and existing saved drafts)
  useEffect(() => {
    if (user?.role !== 'faculty') {
      setLockedAssignment(null);
      return;
    }
    const lookupCode = assignedCodeParam || loadedSubmissionCode;
    const match = findMatchingAssignment(facultyAssignments, lookupCode);

    if (match) {
      setLockedAssignment(match);
      if (!readOnlyMode && !isReadOnly) {
        const applyKey = `${courseId}:${match._id || match.courseCode}`;
        if (appliedAssignmentKeyRef.current !== applyKey) {
          appliedAssignmentKeyRef.current = applyKey;
          setCourse((prev) => applyAssignmentPrescriptions(prev, match, is2026));
        }
      }
    } else {
      setLockedAssignment(null);
      if (assignedCodeParam && !readOnlyMode && !isReadOnly) {
        setCourse((prev) => ({
          ...prev,
          code: prev.code || assignedCodeParam,
        }));
      }
    }
  }, [
    facultyAssignments,
    assignedCodeParam,
    loadedSubmissionCode,
    courseId,
    user?.role,
    sem,
    type,
    scheme.id,
    currentDept.id,
    currentDept.name,
    readOnlyMode,
    isReadOnly,
    is2026,
  ]);

  // Enforce read-only state on Course Code and Course Title inputs inside SyllabusEditor when locked
  useEffect(() => {
    if (activeTab !== 'edit' || !lockedAssignment || !editorWrapperRef.current) return;
    const labels = editorWrapperRef.current.querySelectorAll('label');
    labels.forEach((lbl) => {
      const txt = lbl.textContent || '';
      if (txt.includes('Course Code') || txt.includes('Course Title')) {
        const input = lbl.parentElement?.querySelector('input');
        if (input) {
          input.readOnly = true;
          input.setAttribute('aria-readonly', 'true');
          input.title = 'Assigned by HOD (read-only)';
          input.classList.add('bg-slate-200', 'text-slate-600', 'cursor-not-allowed', 'opacity-80');
        }
      }
    });
  }, [activeTab, lockedAssignment, course.code, course.title]);

  const handleSaveToBackend = async (submitToHOD = false) => {
    const approvedLocked = user?.role === 'faculty' && submissionStatus === 'approved_by_hod';
    if (isReadOnly || approvedLocked) {
      alert(
        approvedLocked
          ? 'Approved syllabi are locked and cannot be edited unless the HOD sends them back for revision.'
          : 'This course syllabus is in read-only mode and can only be edited by its respective authoring faculty.'
      );
      return;
    }
    if (!course.code || !course.title) {
      alert('Please fill in Course Code and Course Title before submitting.');
      return;
    }
    if (is2026 && submitToHOD) {
      const err2026 = validateCourse2026(course);
      if (err2026) {
        setSaveError(err2026);
        return;
      }
    }
    setSaveError('');
    setSaving(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/syllabus/save`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          courseId: courseId && courseId !== 'new' && courseId !== 'default' && !courseId.startsWith('draft-') ? courseId : undefined,
          category: type,
          department: currentDept.id,
          departmentName: currentDept.name,
          scheme: scheme.label,
          schemeId: scheme.id,
          year: Math.ceil(sem / 2),
          semester: sem,
          courseCode: course.code,
          courseTitle: course.title,
          syllabusData: course,
          submitToHOD,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        const errMsg = data.message || 'Failed to save';
        setSaveError(errMsg);
        return;
      }
      setSubmissionStatus(data.submission.status);
      setHodRemarks(data.submission.hodRemarks || '');
      flash(data.message, 4000);

      const savedId = data.submission._id;
      const localKey = `syllabus-course:${type}:${currentDept.id}:${sem}:${scheme.id}:${savedId}`;
      localStorage.setItem(localKey, JSON.stringify(data.submission));

      if (courseId === 'new' && savedId) {
        navigate(`/syllabus/${type}/${currentDept.id}/${sem}/${scheme.id}/${savedId}`, { replace: true });
      }
    } catch (err) {
      setSaveError(err.message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const footerDept =
    (effectiveBranchId &&
      (UG_DEPARTMENTS.find((d) => doDepartmentsMatch(d.id, effectiveBranchId)) ||
        getAnyDepartmentById(effectiveBranchId))) ||
    currentDept;
  const footerLeft = `${yearLabel({ category: type, sem, dept: footerDept })}: 2026-27`;

  const getImportSubjectExpectation = () => ({
    expectedCode:
      lockedAssignment?.courseCode ||
      assignedCodeParam ||
      (isRealSubmission ? loadedSubmissionCode || course?.code : ''),
    expectedTitle: lockedAssignment?.courseTitle || course?.title || '',
    branchVariants: lockedAssignment?.branchVariants || [],
    isCommon: Boolean(lockedAssignment?.isCommon || isCommonBshSubject),
  });

  // Ingestion from pasted text
  const handleTextParse = () => {
    if (isReadOnly || (user?.role === 'faculty' && submissionStatus === 'approved_by_hod')) {
      return;
    }
    if (!rawText.trim()) {
      setImportError('Please paste the faculty syllabus text first.');
      return;
    }
    const parsed = parseRawSyllabusText(normalizeImportTextForParser(rawText), makeBlank());
    const check = validateImportedSubject({
      rawText,
      parsedCourse: parsed,
      ...getImportSubjectExpectation(),
    });
    if (!check.valid) {
      setImportError(check.errorMessage);
      setImportWarning('');
      setFeedback('');
      return;
    }

    parsed.poPsoMapping = is2026
      ? calculatePoAverages2026(parsed.cos)
      : calculatePoPsoAverages(parsed.cos);

    const { course: merged, schemeValuesDiffer } = mergeImportedSyllabusContent({
      currentCourse: course,
      parsedCourse: parsed,
      rawText,
      is2026,
      lockedAssignment,
    });

    setImportError('');
    setImportWarning(
      schemeValuesDiffer
        ? 'Document values differ from the HOD-assigned scheme. Scheme values were retained.'
        : ''
    );
    setCourseLocked(merged);
    setActiveTab('edit');
    flash('Text processed and mapped into fields successfully!', 3000);
  };

  // Ingestion from file upload.
  // Plain-text files are read into the paste box. PDF / Word / images cannot be read yet,
  // so we say so instead of filling the form with made-up values.
  const handleFileUpload = (e) => {
    if (isReadOnly || (user?.role === 'faculty' && submissionStatus === 'approved_by_hod')) {
      e.target.value = '';
      return;
    }
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;

    if (/\.(txt|md)$/i.test(file.name)) {
      const reader = new FileReader();
      reader.onload = () => {
        const fileText = String(reader.result || '');
        const parsed = parseRawSyllabusText(normalizeImportTextForParser(fileText), makeBlank());
        const check = validateImportedSubject({
          rawText: fileText,
          parsedCourse: parsed,
          filename: file.name,
          ...getImportSubjectExpectation(),
        });
        if (!check.valid) {
          setImportError(check.errorMessage);
          setImportWarning('');
          setFeedback('');
          return;
        }
        setImportError('');
        setRawText(fileText);
        flash(`"${file.name}" loaded into the text box. Click "Extract and Populate Fields".`);
      };
      reader.onerror = () => flash('Could not read that file.');
      reader.readAsText(file);
      return;
    }

    const fileCode = detectCourseCodeFromFilename(file.name);
    if (fileCode) {
      const check = validateImportedSubject({
        rawText: '',
        filename: file.name,
        ...getImportSubjectExpectation(),
      });
      if (!check.valid) {
        setImportError(check.errorMessage);
        setImportWarning('');
        setFeedback('');
        return;
      }
    }

    setImportError('');
    flash(
      `Reading "${file.name}" is not available yet. Open the file, copy its text and paste it into Option A.`,
      6000
    );
  };

  // Reset all fields
  const handleReset = () => {
    if (window.confirm('Clear all fields and start a fresh blank syllabus?')) {
      setCourseLocked(
        lockedAssignment
          ? applyAssignmentPrescriptions(makeBlank(), lockedAssignment, is2026)
          : makeBlank()
      );
      setImportWarning('');
      setImportError('');
      setRawText('');
    }
  };

  const handleSaveHodCommonPreview = async () => {
    if (!canHodEditCommonInPreview) return;
    const trimmedCode = String(course.code || '').trim().toUpperCase();
    const trimmedTitle = String(course.title || '').trim();
    if (!trimmedCode || !trimmedTitle) {
      setHodPreviewError('Course Code and Course Title are required.');
      return;
    }

    setHodPreviewError('');
    setHodPreviewSaving(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/syllabus/hod/common-preview/${courseId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          branch: effectiveBranchId,
          courseCode: trimmedCode,
          courseTitle: trimmedTitle,
          syllabusData: { ...course, code: trimmedCode, title: trimmedTitle },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to save changes.');

      setCourse((prev) => ({
        ...prev,
        code: data.submission?.courseCode || trimmedCode,
        title: data.submission?.courseTitle || trimmedTitle,
      }));
      if (effectiveBranchId) {
        const nextParams = new URLSearchParams(window.location.search);
        nextParams.set('mode', 'view');
        nextParams.set('branch', effectiveBranchId);
        nextParams.set('code', data.submission?.courseCode || trimmedCode);
        nextParams.set('title', data.submission?.courseTitle || trimmedTitle);
        navigate(
          `/syllabus/${type}/${currentDept.id}/${sem}/${scheme.id}/${courseId}?${nextParams.toString()}`,
          { replace: true }
        );
      }
      flash(data.message || 'Saved common subject changes!', 4000);
    } catch (err) {
      setHodPreviewError(err.message || 'Failed to save changes.');
    } finally {
      setHodPreviewSaving(false);
    }
  };

  // The print layout only shows the formatted syllabus, so open the preview first
  const handlePrint = () => {
    setActiveTab('preview');
    const prevTitle = document.title;
    // Suppress document title during print so browser print header has no title text
    document.title = '';
    setTimeout(() => {
      window.print();
      setTimeout(() => {
        document.title = prevTitle;
      }, 1000);
    }, 200);
  };

  const tabClass = (tab) =>
    `px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${activeTab === tab ? 'bg-white text-orange-600 shadow-sm' : 'text-slate-600 hover:text-slate-900'
    }`;

  return (
    <div className="space-y-6 pb-20">
      {/* Top Action Bar */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 bg-white p-4 rounded-3xl border border-slate-200 shadow-sm no-print">
        <div className="flex items-center gap-3">
          <Link
            to={
              user?.role === 'hod'
                ? '/hod'
                : isReadOnly || readOnlyMode || submissionStatus === 'approved_by_hod'
                  ? '/home'
                  : `/syllabus/${type}/${currentDept.id}/${sem}/${scheme.id}`
            }
            title={
              user?.role === 'hod'
                ? 'Back to HOD Console'
                : isReadOnly || readOnlyMode || submissionStatus === 'approved_by_hod'
                  ? 'Back to Home'
                  : 'Back to courses'
            }
            className="p-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold px-2.5 py-0.5 bg-orange-100 text-orange-700 rounded-md">
                {currentDept.code}
              </span>
              <h2 className="font-extrabold text-slate-800 text-base sm:text-lg">
                {currentDept.name} • Syllabus Studio
              </h2>
            </div>
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 mt-0.5">
              <span>Semester {sem} • {scheme.label} • {course.code || 'Course Code (Pending)'} — {course.title || 'Course Title (Pending)'}</span>
              {submissionStatus === 'submitted_to_hod' && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                  ⏳ Awaiting HOD Review
                </span>
              )}
              {submissionStatus === 'approved_by_hod' && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                  ✓ Approved by HOD
                </span>
              )}
              {submissionStatus === 'revision_requested' && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                  ⚠ Revision Requested
                </span>
              )}
              {submissionStatus === 'draft' && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                  Draft
                </span>
              )}
            </div>
          </div>
        </div>

        {/* View Mode Controls */}
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto justify-end">
          <div className="flex bg-slate-100 p-1.5 rounded-2xl">
            <button
              type="button"
              onClick={() => setActiveTab('edit')}
              disabled={isReadOnly}
              className={`${tabClass('edit')} ${isReadOnly ? 'opacity-40 cursor-not-allowed' : ''}`}
            >
              <Edit3 className="w-3.5 h-3.5" /> 1. Author / Edit
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('upload')}
              disabled={isReadOnly}
              className={`${tabClass('upload')} ${isReadOnly ? 'opacity-40 cursor-not-allowed' : ''}`}
            >
              <Upload className="w-3.5 h-3.5" /> 2. Import Text/File
            </button>
            <button type="button" onClick={() => setActiveTab('preview')} className={tabClass('preview')}>
              <Eye className="w-3.5 h-3.5" /> 3. Official Preview
            </button>
          </div>

          {!isReadOnly ? (
            <>
              <button
                type="button"
                onClick={handleReset}
                title="Clear & Reset"
                className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => handleSaveToBackend(false)}
                disabled={saving}
                title="Save draft to portal"
                className="px-3.5 py-2 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all"
              >
                <Save className="w-3.5 h-3.5 text-slate-500" />
                <span>{saving ? 'Saving...' : 'Save Draft'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleSaveToBackend(true)}
                disabled={saving}
                title="Submit formatted syllabus to department HOD"
                className="px-3.5 py-2 rounded-2xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-md transition-all cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Submit to HOD</span>
              </button>
            </>
          ) : (
            <div className="px-3.5 py-2 rounded-2xl bg-slate-100 text-slate-700 text-xs font-semibold flex items-center gap-1.5 border border-slate-200">
              {canHodEditCommonInPreview ? (
                <>
                  <Edit3 className="w-3.5 h-3.5 text-orange-600" />
                  <span>HOD Preview Edit (Common BSH)</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5 text-slate-500" />
                  <span>Read-Only {authorInfo ? `• Author: ${authorInfo}` : ''}</span>
                </>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handlePrint}
            title="Export official SDMCET PDF. In Chrome/Edge print dialog, uncheck 'Headers and footers' under More settings for a 100% clean official document."
            className="px-4 py-2 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-2 shadow-md transition-all cursor-pointer"
          >
            <Printer className="w-4 h-4 text-orange-400" />
            <span>Print PDF</span>
          </button>
        </div>
      </div>

      {isReadOnly && !canHodEditCommonInPreview && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl text-xs flex items-center gap-2 shadow-sm no-print">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Viewing official syllabus copy authored by <strong>{authorInfo || 'respective faculty'}</strong>. Only the respective authoring faculty can edit and submit changes.
          </span>
        </div>
      )}

      {submissionStatus === 'revision_requested' && (
        <div className="p-4 bg-rose-50 border border-rose-200 text-rose-900 rounded-2xl text-xs flex items-start gap-2.5 shadow-sm no-print">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-bold">HOD Requested Revisions:</div>
            <div className="text-rose-700">{hodRemarks || 'Please update the syllabus details and resubmit.'}</div>
          </div>
        </div>
      )}

      {lockedAssignment && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl text-xs flex items-center gap-2 shadow-sm no-print">
          <Lock className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Assigned subject: <strong className="font-mono">{lockedAssignment.courseCode}</strong> — <strong>{lockedAssignment.courseTitle}</strong>. Course code and title are locked to your HOD&apos;s assignment.
          </span>
        </div>
      )}

      {saveError && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs flex items-center gap-2 shadow-sm no-print">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      {feedback && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl text-xs flex items-center gap-2 shadow-sm no-print">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {importError && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs flex items-center gap-2 shadow-sm no-print">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{importError}</span>
        </div>
      )}

      {importWarning && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl text-xs flex items-center gap-2 shadow-sm no-print">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{importWarning}</span>
        </div>
      )}

      {/* TAB 1: DYNAMIC AUTHORING FORM */}
      {activeTab === 'edit' && (
        <div ref={editorWrapperRef}>
          <SyllabusEditor course={course} setCourse={setCourseLocked} schemeId={scheme.id} onPreview={() => setActiveTab('preview')} />
        </div>
      )}

      {/* TAB 2: IMPORT VIA UNSTRUCTURED TEXT OR FILE UPLOAD */}
      {activeTab === 'upload' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 space-y-6 shadow-sm no-print max-w-4xl mx-auto">
          <div>
            <h3 className="text-lg font-extrabold text-slate-900">Import Raw Syllabus from Text, PDF, or Photo</h3>
            <p className="text-xs text-slate-500 mt-1">
              Paste unformatted notes or syllabus documents. The engine will extract all parameters and populate the
              authoring form automatically.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Option A: Paste Unstructured Syllabus Text
              </label>
              <textarea
                rows="8"
                placeholder={`Paste syllabus details here...\n\nExample:\nCourse Code: 22UCSC300\nCourse Title: Data Structures and Applications\nContact Hours: 52\nPrerequisites: C Programming\nCLO: Understanding stack and queue data structures.\n...`}
                value={rawText}
                onChange={(e) => {
                  setRawText(e.target.value);
                  if (importError) setImportError('');
                }}
                className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-mono"
              />
              {importError && (
                <div className="mt-2 p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs flex items-center gap-2 shadow-xs">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{importError}</span>
                </div>
              )}
              <button
                type="button"
                onClick={handleTextParse}
                className="mt-2 px-5 py-2.5 bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold rounded-xl shadow cursor-pointer"
              >
                Extract and Populate Fields
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100">
              <div className="border-2 border-dashed border-slate-200 rounded-2xl p-6 text-center space-y-3">
                <Upload className="w-8 h-8 text-slate-400 mx-auto" />
                <div className="text-xs font-bold text-slate-700">Option B: Upload PDF/DOCX</div>
                <input
                  type="file"
                  id="pdf-doc-input"
                  accept=".pdf,.docx,.doc,.txt"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <label
                  htmlFor="pdf-doc-input"
                  className="inline-block px-4 py-2 bg-slate-900 hover:bg-orange-600 text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  Choose Document
                </label>
              </div>

              <div className="border-2 border-dashed border-slate-200 rounded-2xl p-6 text-center space-y-3">
                <Image className="w-8 h-8 text-slate-400 mx-auto" />
                <div className="text-xs font-bold text-slate-700">Option C: Upload Photo/Scan</div>
                <input
                  type="file"
                  id="img-doc-input"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <label
                  htmlFor="img-doc-input"
                  className="inline-block px-4 py-2 bg-slate-900 hover:bg-orange-600 text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  Choose Image
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: OFFICIAL SDMCET FORMATTED DOCUMENT PREVIEW */}
      {activeTab === 'preview' && (
        <div className="space-y-4">
          {(!isReadOnly || canHodEditCommonInPreview) && (
            <div className="max-w-4xl mx-auto p-3.5 bg-sky-50 border border-sky-200 text-sky-900 rounded-2xl text-xs flex items-start gap-2 shadow-sm no-print">
              <Edit3 className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
              <span>
                {canHodEditCommonInPreview && isReadOnly
                  ? 'HOD Edit Mode (BSH / Common Subject): Click Course Code or Course Title on the syllabus below (or edit in the bar below) and click Save Changes.'
                  : 'This page is editable: click any text to change it, then click outside it to save (Esc cancels). Changes also update the Author / Edit form. To add or remove COs, units or books, use the Author / Edit tab.'}
              </span>
            </div>
          )}

          {canHodEditCommonInPreview && (
            <div className="max-w-4xl mx-auto bg-white border border-orange-200 rounded-2xl p-4 shadow-sm no-print space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-extrabold text-slate-900">
                    Edit BSH / Common Subject ({effectiveBranchId ? `${footerDept?.code || effectiveBranchId.toUpperCase()} Variant` : 'Common Subject'})
                  </span>
                  <p className="text-[11px] text-slate-500">
                    Update the Course Code &amp; Course Title directly from Official Preview and save to MongoDB.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSaveHodCommonPreview}
                  disabled={hodPreviewSaving}
                  className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold flex items-center gap-1.5 shadow cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{hodPreviewSaving ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>

              {hodPreviewError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{hodPreviewError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Course Code
                  </label>
                  <input
                    type="text"
                    value={course.code || ''}
                    onChange={(e) => setCourse((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))}
                    placeholder="e.g. 26UMATCS11"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div className="sm:col-span-8">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Course Title
                  </label>
                  <input
                    type="text"
                    value={course.title || ''}
                    onChange={(e) => setCourse((prev) => ({ ...prev, title: e.target.value }))}
                    placeholder="e.g. Mathematics -I for CS stream"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Typography & Layout Formatting Toolbar */}
          <div className="max-w-4xl mx-auto bg-white border border-slate-200 rounded-2xl p-4 shadow-sm no-print">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 mb-3">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-orange-600" />
                <span className="text-xs font-bold text-slate-800">Preview Typography & Layout Controls</span>
                <span className="text-[10px] font-semibold bg-orange-100 text-orange-800 px-2 py-0.5 rounded-full">
                  BoS Default Applied
                </span>
              </div>
              <button
                type="button"
                onClick={() => setFormatting(BOS_DEFAULT_FORMATTING)}
                className="text-[11px] font-semibold text-slate-500 hover:text-orange-600 flex items-center gap-1 transition-colors"
                title="Reset to SDMCET BoS Standards"
              >
                <RotateCcw className="w-3 h-3" />
                Reset to BoS Default
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {/* 1. Font Style */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1 flex items-center gap-1">
                  <Type className="w-3 h-3 text-slate-400" /> Font Style
                </label>
                <select
                  value={formatting.fontFamily}
                  onChange={(e) => setFormatting((prev) => ({ ...prev, fontFamily: e.target.value }))}
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 font-medium text-slate-700 focus:outline-none focus:ring-1 focus:ring-orange-500"
                >
                  <option value='Arial, "Arial MT", sans-serif'>Arial (BoS Standard)</option>
                  <option value='"Arial MT", Arial, sans-serif'>Arial MT</option>
                  <option value='Calibri, Candara, Segoe, sans-serif'>Calibri</option>
                  <option value='"Times New Roman", Times, serif'>Times New Roman</option>
                  <option value='Georgia, serif'>Georgia</option>
                </select>
              </div>

              {/* 2. Font Size */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Font Size
                </label>
                <select
                  value={formatting.fontSize}
                  onChange={(e) => setFormatting((prev) => ({ ...prev, fontSize: e.target.value }))}
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 font-medium text-slate-700 focus:outline-none focus:ring-1 focus:ring-orange-500"
                >
                  <option value="11pt">11pt (Compact)</option>
                  <option value="12pt">12pt (Small)</option>
                  <option value="13pt">13pt (Official BoS Standard)</option>
                  <option value="14pt">14pt (Medium)</option>
                  <option value="15pt">15pt (Large)</option>
                  <option value="16pt">16pt (Extra Large)</option>
                  <option value="11px">11px</option>
                  <option value="12px">12px</option>
                  <option value="13px">13px</option>
                  <option value="14px">14px</option>
                  <option value="16px">16px</option>
                </select>
              </div>

              {/* 3. Bold Option */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1 flex items-center gap-1">
                  <Bold className="w-3 h-3 text-slate-400" /> Bold
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const sel = window.getSelection();
                    if (sel && sel.toString().trim().length > 0) {
                      document.execCommand('bold', false, null);
                    } else {
                      setFormatting((prev) => ({ ...prev, isBold: !prev.isBold }));
                    }
                  }}
                  title="Toggle Bold for document (or highlight text and click to bold selection)"
                  className={`w-full py-1.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${formatting.isBold
                    ? 'bg-orange-600 text-white border-orange-600 shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                >
                  <Bold className="w-3.5 h-3.5" />
                  <span>{formatting.isBold ? 'Bold: ON' : 'Bold: OFF'}</span>
                </button>
              </div>

              {/* 4. Alignment */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Alignment
                </label>
                <div className="flex items-center gap-1 bg-slate-50 p-1 border border-slate-200 rounded-xl">
                  {[
                    { key: 'justify', icon: AlignJustify, label: 'Justified (BoS)' },
                    { key: 'left', icon: AlignLeft, label: 'Left' },
                    { key: 'center', icon: AlignCenter, label: 'Center' },
                    { key: 'right', icon: AlignRight, label: 'Right' },
                  ].map(({ key, icon: Icon, label }) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFormatting((prev) => ({ ...prev, alignment: key }))}
                      title={label}
                      className={`flex-1 py-1 flex justify-center items-center rounded-lg transition-all ${formatting.alignment === key
                        ? 'bg-orange-600 text-white shadow-xs font-bold'
                        : 'text-slate-600 hover:bg-slate-200'
                        }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  ))}
                </div>
              </div>

              {/* 5. Line Spacing */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Line Spacing
                </label>
                <select
                  value={formatting.lineSpacing}
                  onChange={(e) => setFormatting((prev) => ({ ...prev, lineSpacing: e.target.value }))}
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 font-medium text-slate-700 focus:outline-none focus:ring-1 focus:ring-orange-500"
                >
                  <option value="1.0">1.0 (Single)</option>
                  <option value="1.15">1.15 (Official BoS Standard)</option>
                  <option value="1.25">1.25</option>
                  <option value="1.5">1.5 (1.5 lines)</option>
                  <option value="2.0">2.0 (Double)</option>
                </select>
              </div>
            </div>
          </div>

          <SyllabusDocument
            course={course}
            schemeId={scheme.id}
            footerLeft={footerLeft}
            editable={!isReadOnly || canHodEditCommonInPreview}
            onCourseChange={setCourseLocked}
            formatting={formatting}
            isLastCourse={true}
          />
        </div>
      )}
    </div>
  );
}

// Route: /syllabus/:category/:deptId/:sem/:schemeId/:courseId  (opened for a course or new course)
export default function SyllabusStudio() {
  const { category, deptId, sem, schemeId, courseId } = useParams();
  const [searchParams] = useSearchParams();
  const readOnlyMode = searchParams.get('mode') === 'view';
  const assignedCodeParam = (searchParams.get('code') || '').trim().toUpperCase();
  const branchParam = (searchParams.get('branch') || '').trim();
  const previewTitleParam = (searchParams.get('title') || '').trim();
  const { user } = useAuth();

  const type = category === 'pg' ? 'pg' : 'ug';
  const currentDept =
    (type === 'pg' ? PG_DEPARTMENTS : UG_DEPARTMENTS).find((d) => d.id === deptId) ||
    (type === 'ug' ? getAnyDepartmentById(deptId) : null);
  const scheme = SCHEMES.find((s) => s.id === schemeId);
  const semNum = Number(sem);

  if (!currentDept) return <NotFound message="That department or programme does not exist." />;
  if (!scheme) return <NotFound message="That scheme does not exist." />;
  if (!Number.isInteger(semNum) || semNum < 1 || semNum > SEMESTER_COUNT[type]) {
    return <NotFound message={`Semester must be between 1 and ${SEMESTER_COUNT[type]}.`} />;
  }

  const effectiveCourseId = courseId || 'default';
  const codeSuffix = effectiveCourseId === 'new' && assignedCodeParam ? `:${assignedCodeParam}` : '';
  const storageKey = `syllabus-draft:${user?.id || 'anon'}:${type}:${deptId}:${semNum}:${schemeId}:${effectiveCourseId}${codeSuffix}`;

  // key remounts the studio (and its draft) whenever the selection changes
  return (
    <Studio
      key={`${storageKey}:${effectiveCourseId}`}
      type={type}
      currentDept={currentDept}
      sem={semNum}
      scheme={scheme}
      courseId={effectiveCourseId}
      readOnlyMode={readOnlyMode}
      assignedCodeParam={assignedCodeParam}
      branchParam={branchParam}
      previewTitleParam={previewTitleParam}
      storageKey={storageKey}
    />
  );
}
