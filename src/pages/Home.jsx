import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { API_URL } from '../api'
import { UG_DEPARTMENTS, PG_DEPARTMENTS, getAnyDepartmentById } from '../data/departments'
import { SCHEMES } from '../data/schemes'
import { doDepartmentsMatch } from '../utils/deptHelper'
import collegeImg from '../assets/college-image.png'
import './home.css'

export default function Home() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [assignments, setAssignments] = useState([])
  const [assignmentsLoading, setAssignmentsLoading] = useState(false)

  useEffect(() => {
    if (user?.role !== 'faculty') {
      setAssignments([])
      return
    }
    const token = localStorage.getItem('token')
    if (!token) return

    let cancelled = false
    setAssignmentsLoading(true)
    fetch(`${API_URL}/syllabus/my-assignments`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (cancelled) return
        const list = Array.isArray(data) ? data : []
        setAssignments(list)

        if (list.some((a) => a.isNew)) {
          fetch(`${API_URL}/syllabus/my-assignments/seen`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${token}` },
          })
            .then((r) => {
              if (r.ok) {
                window.dispatchEvent(new CustomEvent('assignments-seen'))
              }
            })
            .catch(() => {})
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setAssignmentsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [user?.role])

  // Makes a dial work with mouse click and with the Enter / Space keys
  const goTo = (path) => ({
    onClick: () => navigate(path),
    onKeyDown: (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        navigate(path)
      }
    },
  })

  return (
    <div className="home-page-root">
      {/* HERO SECTION WITH SDMCET CAMPUS PANORAMA */}
      <section className="home-hero-section">
        <div
          className="hero-background-image"
          style={{ backgroundImage: `url(${collegeImg})` }}
        >
          <div className="hero-gradient-overlay" />
          <div className="hero-ambient-mist" />
        </div>

        <div className="hero-content-container">
          <div className="hero-text-block">
            <div className="hero-institution-pill">
              <span className="inst-dot" />
              <span>SDM College of Engineering & Technology, Dharwad</span>
            </div>
            <h1 className="hero-title">
              Autonomous Curriculum <br />
              <span className="highlight-text">Syllabus Formatter</span>
            </h1>
            <p className="hero-tagline">
              An intelligent, schema-driven academic platform engineered to author, validate, and generate
              standardized syllabus documents adhering to Outcome-Based Education (OBE) and SDMCET BoS standards.
            </p>

            <div className="hero-stats-row">
              <div className="hero-stat-card">
                <span className="stat-value">8</span>
                <span className="stat-label">UG Engineering Programmes</span>
              </div>
              <div className="hero-stat-card">
                <span className="stat-value">6</span>
                <span className="stat-label">PG Master's Programmes</span>
              </div>
            </div>
          </div>

          {/* ROLE-BASED ACTION DIALS */}
          <div className="hero-interactive-dials" aria-label="Action portal">
            {user?.role === 'admin' ? (
              <div
                className="programme-circle-dial dial-ug"
                {...goTo('/admin')}
                role="button"
                tabIndex={0}
                title="Open Admin Governance Hub"
                style={{ width: '160px', height: '160px' }}
              >
                <div className="circle-pulse-ring" />
                <div className="circle-inner-content">
                  <span className="circle-badge" style={{ background: '#ea580c' }}>ADMIN</span>
                  <span className="circle-name">Admin Hub</span>
                  <small className="circle-desc">HOD & Syllabus Approvals</small>
                  <span className="circle-arrow">→</span>
                </div>
              </div>
            ) : user?.role === 'hod' ? (
              <div
                className="programme-circle-dial dial-ug"
                {...goTo('/hod')}
                role="button"
                tabIndex={0}
                title="Open HOD Department Console"
                style={{ width: '160px', height: '160px' }}
              >
                <div className="circle-pulse-ring" />
                <div className="circle-inner-content">
                  <span className="circle-badge" style={{ background: '#d97706' }}>HOD</span>
                  <span className="circle-name">HOD Console</span>
                  <small className="circle-desc">Review & Merge Syllabi</small>
                  <span className="circle-arrow">→</span>
                </div>
              </div>
            ) : (
              <>
                {/* UG Circular Dial */}
                <div
                  className="programme-circle-dial dial-ug"
                  {...goTo('/ug')}
                  role="button"
                  tabIndex={0}
                  title="Click to view Undergraduate Courses"
                >
                  <div className="circle-pulse-ring" />
                  <div className="circle-inner-content">
                    <span className="circle-badge">UG</span>
                    <span className="circle-name">Undergraduate</span>
                    <small className="circle-desc">B.E. (12 Disciplines)</small>
                    <span className="circle-arrow">→</span>
                  </div>
                </div>

                {/* PG Circular Dial */}
                <div
                  className="programme-circle-dial dial-pg"
                  {...goTo('/pg')}
                  role="button"
                  tabIndex={0}
                  title="Click to view Postgraduate Courses"
                >
                  <div className="circle-pulse-ring" />
                  <div className="circle-inner-content">
                    <span className="circle-badge">PG</span>
                    <span className="circle-name">Postgraduate</span>
                    <small className="circle-desc">M.Tech & MBA (6)</small>
                    <span className="circle-arrow">→</span>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {user?.role === 'faculty' && (
          <div
            className="relative z-10 w-full mx-auto mt-10 bg-slate-900/85 backdrop-blur-xl border border-white/20 rounded-3xl p-6 shadow-2xl text-white"
            style={{ maxWidth: '1360px' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-white/10">
              <div>
                <h2 className="text-base font-extrabold text-white">
                  My Assigned Subjects ({assignments.length})
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Subjects assigned to you by your Department HOD.
                </p>
              </div>
            </div>

            {assignmentsLoading ? (
              <p className="text-xs text-slate-300 py-6 text-center">Loading assigned subjects...</p>
            ) : assignments.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-300">
                No subjects assigned yet. Your HOD will assign subjects to you here.
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {assignments.map((a) => {
                  const cat = a.category === 'pg' ? 'pg' : 'ug'
                  const deptList = cat === 'pg' ? PG_DEPARTMENTS : UG_DEPARTMENTS
                  const matchedDept = deptList.find(
                    (d) =>
                      doDepartmentsMatch(d.id, a.department) ||
                      doDepartmentsMatch(d.name, a.department) ||
                      doDepartmentsMatch(d.code, a.department)
                  ) || getAnyDepartmentById(a.department)
                  const deptSlug = matchedDept ? matchedDept.id : String(a.department || '').toLowerCase()
                  const matchedScheme =
                    SCHEMES.find((s) => s.id === a.schemeId || s.label === a.scheme) || SCHEMES[0]
                  const schemeSlug = a.schemeId || matchedScheme?.id || '2022'

                  const startQuery = new URLSearchParams({ code: a.courseCode || '' })
                  if (a.targetBranch) startQuery.set('branch', a.targetBranch)
                  if (a._id) startQuery.set('assignmentId', a._id)

                  let actionLabel = 'Start syllabus'
                  let targetPath = `/syllabus/${cat}/${deptSlug}/${a.semester}/${schemeSlug}/new?${startQuery.toString()}`
                  if (a.submissionId) {
                    if (a.status === 'submitted_to_hod' || a.status === 'approved_by_hod') {
                      actionLabel = 'View'
                      targetPath = `/syllabus/${cat}/${deptSlug}/${a.semester}/${schemeSlug}/${a.submissionId}?mode=view`
                    } else {
                      actionLabel = 'Continue'
                      targetPath = `/syllabus/${cat}/${deptSlug}/${a.semester}/${schemeSlug}/${a.submissionId}`
                    }
                  }

                  const statusMap = {
                    not_started: { text: 'Not started', cls: 'bg-white/10 text-slate-200 border-white/20' },
                    draft: { text: 'Draft', cls: 'bg-sky-500/20 text-sky-200 border-sky-400/40' },
                    submitted_to_hod: { text: 'Submitted', cls: 'bg-amber-500/20 text-amber-200 border-amber-400/40' },
                    approved_by_hod: { text: 'Approved', cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40' },
                    revision_requested: { text: 'Revision requested', cls: 'bg-rose-500/20 text-rose-200 border-rose-400/40' },
                  }
                  const badge = statusMap[a.status] || statusMap.not_started
                  const targetBranchLabel = a.targetBranchName || (a.targetBranch ? String(a.targetBranch).toUpperCase() : '')

                  return (
                    <div
                      key={a._id}
                      className="p-4 rounded-2xl bg-white/5 border border-white/15 flex flex-col justify-between gap-3 hover:bg-white/[0.08] transition-all"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-orange-500/20 text-orange-300 border border-orange-500/30">
                            {a.courseCode}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.cls}`}>
                            {badge.text}
                          </span>
                          {targetBranchLabel && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/20 text-indigo-200 border border-indigo-400/40">
                              Branch: {targetBranchLabel}
                            </span>
                          )}
                          {(a.isCrossDepartment ||
                            (user?.department && !doDepartmentsMatch(user.department, a.department))) && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-200 border border-sky-400/40">
                              Dept: {a.teachingDeptCode || matchedDept?.code || String(a.ownerDepartment || a.department || '').toUpperCase()}
                            </span>
                          )}
                          {a.isNew && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-500 text-white">
                              New
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-bold text-white leading-snug">
                          {a.courseTitle}
                        </div>
                        <div className="text-[11px] text-slate-300 space-y-0.5">
                          <div>
                            {a.departmentName || a.department}
                            {targetBranchLabel ? ` • For ${targetBranchLabel}` : ''} • Semester {a.semester} • {a.scheme || a.schemeId}
                          </div>
                          <div className="text-slate-400">
                            Assigned by {a.assignedByName || 'HOD'} •{' '}
                            {a.createdAt ? new Date(a.createdAt).toLocaleDateString() : 'Recently'}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => navigate(targetPath)}
                        className="w-full py-2 px-3 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold transition-colors cursor-pointer"
                      >
                        {actionLabel}
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
