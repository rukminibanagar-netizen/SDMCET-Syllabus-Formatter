import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Check,
  X,
  LogOut,
  Clock,
  AlertTriangle,
  RefreshCw,
  Users,
  UserCheck,
  Mail,
  GraduationCap,
  BookOpen,
  Eye,
  CheckCircle,
  XCircle,
  FileText,
  Award,
  Trash2,
} from 'lucide-react';
import { API_URL } from '../api';
import { useAuth } from '../context/AuthContext';
import SyllabusDocument from '../components/SyllabusDocument';
import { doDepartmentsMatch } from '../utils/deptHelper';

export function formatBookSemesterLabel(book) {
  if (!book) return '';
  const sem = Number(book.semester);
  if (Number.isInteger(sem) && sem > 0) {
    return `Semester ${sem}`;
  }
  const fromArray = Array.isArray(book.semesters)
    ? Array.from(
      new Set(book.semesters.map(Number).filter((n) => Number.isInteger(n) && n > 0))
    ).sort((a, b) => a - b)
    : [];
  const fromCourses = Array.isArray(book.mergedSyllabusData)
    ? Array.from(
      new Set(
        book.mergedSyllabusData
          .map((c) => Number(c?.semester))
          .filter((n) => Number.isInteger(n) && n > 0)
      )
    ).sort((a, b) => a - b)
    : [];
  const sems = fromArray.length > 0 ? fromArray : fromCourses;
  if (sems.length === 1) {
    return `Semester ${sems[0]}`;
  }
  if (sems.length > 1) {
    const yr = Number(book.year) || Math.ceil(sems[0] / 2);
    return `Year ${yr} (Sem ${sems.join(' & ')})`;
  }
  const yr = Number(book.year);
  if (Number.isInteger(yr) && yr > 0) {
    return `Year ${yr} (Sem ${yr * 2 - 1} & ${yr * 2})`;
  }
  return 'All Semesters';
}

export default function AdminApprovals() {
  const navigate = useNavigate();
  const [pendingUsers, setPendingUsers] = useState([]);
  const [approvedUsers, setApprovedUsers] = useState([]);
  const [departmentBooks, setDepartmentBooks] = useState([]);
  const [activeTab, setActiveTab] = useState('pending'); // 'pending' | 'approved' | 'syllabi'
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionLoadingId, setActionLoadingId] = useState(null);

  // Syllabus inspection modal state
  const [selectedBook, setSelectedBook] = useState(null);
  const [adminRemarks, setAdminRemarks] = useState('');
  const [bookActionLoading, setBookActionLoading] = useState(false);
  const [deletingBookId, setDeletingBookId] = useState(null);

  // Change HOD modal state
  const [changeHodModal, setChangeHodModal] = useState(null);
  const [hodCandidatesData, setHodCandidatesData] = useState(null);
  const [hodCandidatesLoading, setHodCandidatesLoading] = useState(false);
  const [hodCandidatesError, setHodCandidatesError] = useState('');
  const [selectedNewHodId, setSelectedNewHodId] = useState('');
  const [changeHodSubmitting, setChangeHodSubmitting] = useState(false);

  const token = localStorage.getItem('token');
  const me = JSON.parse(localStorage.getItem('user') || 'null');
  const { signOut } = useAuth();

  const logout = () => {
    signOut();
    navigate('/login');
  };

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  const loadData = async () => {
    setError('');
    setLoading(true);
    try {
      const [resPending, resApproved, resBooks] = await Promise.all([
        fetch(`${API_URL}/admin/pending`, { headers: authHeaders }),
        fetch(`${API_URL}/admin/approved`, { headers: authHeaders }),
        fetch(`${API_URL}/syllabus/admin/books`, { headers: authHeaders }),
      ]);

      if (
        resPending.status === 401 ||
        resPending.status === 403 ||
        resApproved.status === 401 ||
        resApproved.status === 403
      ) {
        logout();
        return;
      }

      const dataPending = await resPending.json();
      const dataApproved = await resApproved.json();
      const dataBooks = resBooks.ok ? await resBooks.json() : [];

      setPendingUsers(Array.isArray(dataPending) ? dataPending : []);
      setApprovedUsers(Array.isArray(dataApproved) ? dataApproved : []);
      setDepartmentBooks(Array.isArray(dataBooks) ? dataBooks : []);
    } catch {
      setError('Cannot reach the server. Make sure the backend is running.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!token || me?.role !== 'admin') {
      navigate('/login');
      return;
    }
    loadData();
  }, []);

  const approveUser = async (id) => {
    setActionLoadingId(id);
    setError('');
    setMessage('');
    try {
      const res = await fetch(`${API_URL}/admin/users/${id}/approve`, {
        method: 'PATCH',
        headers: authHeaders,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || 'Approval failed.');
        return;
      }
      setMessage(data.message || 'Account approved successfully.');

      setPendingUsers((list) => list.filter((u) => u._id !== id));
      if (data.user) {
        setApprovedUsers((list) => [data.user, ...list.filter((u) => u._id !== id)]);
      }
    } catch {
      setError('Cannot reach server to approve user.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const rejectUser = async (id) => {
    setActionLoadingId(id);
    setError('');
    setMessage('');
    try {
      const res = await fetch(`${API_URL}/admin/users/${id}/reject`, {
        method: 'PATCH',
        headers: authHeaders,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || 'Reject action failed.');
        return;
      }
      setMessage('Registration request rejected.');
      setPendingUsers((list) => list.filter((u) => u._id !== id));
    } catch {
      setError('Cannot reach server.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleUpdateRole = async (userId, newRole) => {
    setActionLoadingId(userId);
    setError('');
    setMessage('');
    try {
      const res = await fetch(`${API_URL}/admin/users/${userId}/role`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ role: newRole }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to update role.');
      setApprovedUsers((list) =>
        list.map((u) => (u._id === userId ? { ...u, role: newRole } : u))
      );
      setMessage(`Role updated to ${newRole === 'hod' ? 'Head of Department (HOD)' : 'Faculty'}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoadingId(null);
    }
  };

  const findDeptHod = (dept) =>
    approvedUsers.find(
      (other) => other.role === 'hod' && doDepartmentsMatch(other.department, dept)
    ) || null;

  const openChangeHodModal = async (department, currentHodUser = null) => {
    if (!department) {
      setError('This account does not have a department assigned.');
      return;
    }
    setChangeHodModal({ department, currentHodUser });
    setHodCandidatesData(null);
    setHodCandidatesError('');
    setSelectedNewHodId('');
    setHodCandidatesLoading(true);
    try {
      const res = await fetch(
        `${API_URL}/admin/departments/${encodeURIComponent(department)}/hod-candidates`,
        { headers: authHeaders }
      );
      if (res.status === 401 || res.status === 403) {
        logout();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setHodCandidatesError(data.message || 'Failed to load eligible faculty.');
        return;
      }
      setHodCandidatesData(data);
    } catch {
      setHodCandidatesError('Cannot reach server to load eligible faculty.');
    } finally {
      setHodCandidatesLoading(false);
    }
  };

  const closeChangeHodModal = () => {
    if (changeHodSubmitting) return;
    setChangeHodModal(null);
    setHodCandidatesData(null);
    setHodCandidatesError('');
    setSelectedNewHodId('');
  };

  const handleConfirmChangeHod = async () => {
    if (!changeHodModal?.department || !selectedNewHodId) return;
    setChangeHodSubmitting(true);
    setHodCandidatesError('');
    setError('');
    setMessage('');
    try {
      const res = await fetch(`${API_URL}/admin/departments/change-hod`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          department: changeHodModal.department,
          newHodId: selectedNewHodId,
        }),
      });
      if (res.status === 401 || res.status === 403) {
        logout();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setHodCandidatesError(data.message || 'Failed to change department HOD.');
        return;
      }
      const newName = data.newHod?.name || 'New HOD';
      const prevName = data.previousHod?.name;
      const successMsg =
        data.message ||
        (prevName
          ? `Department HOD changed: ${newName} is now HOD (replaced ${prevName}).`
          : `Department HOD assigned to ${newName}.`);

      setChangeHodModal(null);
      setHodCandidatesData(null);
      setSelectedNewHodId('');
      await loadData();
      setMessage(successMsg);
    } catch {
      setHodCandidatesError('Cannot reach server to change HOD.');
    } finally {
      setChangeHodSubmitting(false);
    }
  };

  const handleReviewBook = async (bookId, action) => {
    setBookActionLoading(true);
    setError('');
    setMessage('');
    try {
      const res = await fetch(`${API_URL}/syllabus/admin/review-book/${bookId}`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ action, remarks: adminRemarks }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Action failed.');
      setMessage(data.message);
      setSelectedBook(null);
      setAdminRemarks('');
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setBookActionLoading(false);
    }
  };

  const handleDeleteBook = async (book) => {
    if (!book?._id) return;
    const deptLabel = book.departmentName || (book.department ? book.department.toUpperCase() : '');
    const semLabel = formatBookSemesterLabel(book);
    if (!window.confirm(`Are you sure you want to delete this syllabus book (${deptLabel} — ${semLabel})?`)) {
      return;
    }
    setDeletingBookId(book._id);
    setError('');
    setMessage('');
    try {
      const res = await fetch(`${API_URL}/syllabus/admin/books/${book._id}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      if (res.status === 401 || res.status === 403) {
        logout();
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Delete failed.');

      if (selectedBook?._id === book._id) {
        setSelectedBook(null);
      }
      setDepartmentBooks((prev) => prev.filter((item) => item._id !== book._id));
      setMessage(data.message || 'Department syllabus book deleted.');
    } catch (err) {
      setError(err.message || 'Failed to delete syllabus book.');
    } finally {
      setDeletingBookId(null);
    }
  };

  return (
    <div className="relative min-h-screen w-full p-4 sm:p-8 select-none">
      {/* Background with Dark Overlay */}
      <div
        className="absolute inset-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: `url('/sdmcet-campus.jpg')` }}
      >
        <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-[2px]" />
      </div>

      <div className="relative z-10 max-w-4xl mx-auto text-white">
        {/* Header Bar */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-white flex items-center justify-center shadow-lg p-1 overflow-hidden shrink-0">
              <img src="/sdmcet-logo.png" alt="SDMCET Logo" className="w-full h-full object-contain" />
            </div>
            <div>
              <h1 className="text-xl font-bold">Faculty Account Approvals & Governance</h1>
              <p className="text-xs text-slate-300">
                Logged in as <strong>{me?.name || 'Administrator'}</strong> ({me?.email || 'rukminibanagar@gmail.com'})
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={loadData}
              title="Refresh lists"
              className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <Link
              to="/home"
              className="px-3 py-2 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/20 border border-white/20 transition-colors"
            >
              Go to portal
            </Link>
            <button
              onClick={logout}
              title="Sign out"
              className="p-2 rounded-xl text-slate-300 hover:text-red-400 hover:bg-white/10 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Status / Feedback Banners */}
        {message && (
          <div className="mb-4 p-3.5 bg-emerald-500/20 border border-emerald-500/40 rounded-2xl text-xs text-emerald-200 flex items-center gap-2 animate-fadeIn">
            <Check className="w-4 h-4 text-emerald-300 shrink-0" />
            <span>{message}</span>
          </div>
        )}
        {error && (
          <div className="mb-4 p-3.5 bg-red-500/20 border border-red-500/40 rounded-2xl text-xs text-red-200 flex items-center gap-2 animate-fadeIn">
            <AlertTriangle className="w-4 h-4 text-red-300 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Main Governance Card */}
        <div className="bg-slate-900/85 backdrop-blur-xl border border-white/20 rounded-3xl p-6 sm:p-7 shadow-2xl">
          {/* Tab Navigation */}
          <div className="flex flex-wrap items-center gap-2 mb-6 border-b border-white/10 pb-4">
            <button
              type="button"
              onClick={() => setActiveTab('pending')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${activeTab === 'pending'
                  ? 'bg-orange-500 text-white shadow-lg shadow-orange-500/30'
                  : 'bg-white/5 hover:bg-white/10 text-slate-300'
                }`}
            >
              <Clock className="w-4 h-4" />
              <span>Pending HOD Requests ({pendingUsers.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('approved')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${activeTab === 'approved'
                  ? 'bg-orange-500 text-white shadow-lg shadow-orange-500/30'
                  : 'bg-white/5 hover:bg-white/10 text-slate-300'
                }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>Approved HODs ({approvedUsers.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('syllabi')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${activeTab === 'syllabi'
                  ? 'bg-orange-500 text-white shadow-lg shadow-orange-500/30'
                  : 'bg-white/5 hover:bg-white/10 text-slate-300'
                }`}
            >
              <BookOpen className="w-4 h-4" />
              <span>Department Syllabus Approvals ({departmentBooks.length})</span>
            </button>
          </div>

          {/* TAB 1: Pending Requests */}
          {activeTab === 'pending' && (
            <div>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <Clock className="w-4 h-4 text-orange-400" />
                  <span>Awaiting Review ({pendingUsers.length})</span>
                </h2>
                <span className="text-xs text-slate-400">
                  Approving an account updates status in MongoDB & sends an email notification.
                </span>
              </div>

              {loading ? (
                <p className="text-xs text-slate-400 py-6 text-center">Loading pending requests...</p>
              ) : pendingUsers.length === 0 ? (
                <div className="p-8 text-center rounded-2xl bg-white/5 border border-white/10 text-slate-400 space-y-1">
                  <Check className="w-6 h-6 text-emerald-400 mx-auto mb-1" />
                  <p className="text-sm font-bold text-white">All caught up!</p>
                  <p className="text-xs">No pending HOD registration requests. (Faculty signup requests are reviewed and approved directly by their Department HODs).</p>
                </div>
              ) : (
                <ul className="space-y-3">
                  {pendingUsers.map((u) => (
                    <li
                      key={u._id}
                      className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-white/5 border border-white/10 hover:bg-white/[0.08] transition-all"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-white">{u.name}</span>
                          {u.department && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-orange-500/20 text-orange-300 border border-orange-500/30 flex items-center gap-1">
                              <GraduationCap className="w-3 h-3" />
                              {u.department}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-300 flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 text-slate-400" />
                          <span>{u.email}</span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Requested: {new Date(u.createdAt).toLocaleString()}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => approveUser(u._id)}
                          disabled={actionLoadingId === u._id}
                          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30 transition-all cursor-pointer shadow-md disabled:opacity-50"
                        >
                          <Check className="w-4 h-4" />
                          <span>{actionLoadingId === u._id ? 'Approving...' : 'Approve & Notify'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => rejectUser(u._id)}
                          disabled={actionLoadingId === u._id}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-red-500/20 text-red-300 border border-red-500/40 hover:bg-red-500/30 transition-all cursor-pointer disabled:opacity-50"
                        >
                          <X className="w-4 h-4" />
                          <span>Reject</span>
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* TAB 2: Approved Accounts & Email Delivery Status */}
          {activeTab === 'approved' && (
            <div>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-emerald-400" />
                  <span>Approved Accounts & Email Delivery Status ({approvedUsers.length})</span>
                </h2>
                <span className="text-xs text-slate-400">
                  Real-time MongoDB status & email delivery telemetry.
                </span>
              </div>

              {loading ? (
                <p className="text-xs text-slate-400 py-6 text-center">Loading approved accounts...</p>
              ) : approvedUsers.length === 0 ? (
                <div className="p-8 text-center rounded-2xl bg-white/5 border border-white/10 text-slate-400 space-y-1">
                  <Users className="w-6 h-6 text-slate-400 mx-auto mb-1" />
                  <p className="text-sm font-bold text-white">No approved accounts yet</p>
                  <p className="text-xs">Once you approve pending requests, they will appear here.</p>
                </div>
              ) : (
                <ul className="space-y-3">
                  {approvedUsers.map((u) => (
                    <li
                      key={u._id}
                      className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-3 hover:bg-white/[0.08] transition-all"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        {/* User Details */}
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-white">{u.name}</span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                              Active / Approved
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${u.role === 'hod'
                                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                  : 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
                                }`}
                            >
                              {u.role === 'hod' ? 'Head of Dept (HOD)' : 'Faculty'}
                            </span>
                            {u.department && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/10 text-slate-300 border border-white/15 flex items-center gap-1">
                                <GraduationCap className="w-3 h-3 text-orange-400" />
                                {u.department}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-300 flex items-center gap-1.5">
                            <Mail className="w-3.5 h-3.5 text-slate-400" />
                            <span>{u.email}</span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Approved: {u.approvedAt ? new Date(u.approvedAt).toLocaleString() : 'Yes'}
                          </div>
                        </div>

                        {/* Account Actions */}
                        <div className="flex flex-wrap items-center gap-2.5">
                          {u.role === 'hod' ? (
                            <button
                              type="button"
                              onClick={() => openChangeHodModal(u.department, u)}
                              disabled={actionLoadingId === u._id}
                              title="Replace department HOD with an approved faculty member"
                              className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/20 text-slate-200 border border-white/20 transition-all cursor-pointer"
                            >
                              <span>Change HOD</span>
                            </button>
                          ) : (() => {
                            const existingDeptHod = findDeptHod(u.department);
                            return existingDeptHod ? (
                              <button
                                type="button"
                                onClick={() => openChangeHodModal(u.department, existingDeptHod)}
                                disabled={actionLoadingId === u._id}
                                title="Department already has a HOD; click to change HOD"
                                className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/20 text-slate-200 border border-white/20 transition-all cursor-pointer"
                              >
                                <span>Change HOD</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleUpdateRole(u._id, 'hod')}
                                disabled={actionLoadingId === u._id}
                                title="Promote faculty to Head of Department"
                                className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/20 text-slate-200 border border-white/20 transition-all cursor-pointer"
                              >
                                <span>Promote to HOD</span>
                              </button>
                            );
                          })()}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* TAB 3: DEPARTMENT SYLLABUS APPROVALS */}
          {activeTab === 'syllabi' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-white/10">
                <div>
                  <h3 className="text-base font-bold text-white">Department Syllabus Books</h3>
                  <p className="text-xs text-slate-400">
                    Compiled by respective Department HODs with College & Department Pre-content.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadData}
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-slate-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
              </div>

              {loading ? (
                <p className="text-xs text-slate-400 py-6 text-center">Loading submitted books...</p>
              ) : departmentBooks.length === 0 ? (
                <div className="p-8 text-center rounded-2xl bg-white/5 border border-white/10 text-slate-400 space-y-1">
                  <BookOpen className="w-6 h-6 text-slate-400 mx-auto mb-1" />
                  <p className="text-sm font-bold text-white">No department books submitted yet</p>
                  <p className="text-xs">Once HODs merge and submit their semester syllabus books, they will appear here for review and approval.</p>
                </div>
              ) : (
                <ul className="space-y-3">
                  {departmentBooks.map((book) => (
                    <li
                      key={book._id}
                      className="p-5 rounded-2xl bg-white/5 border border-white/10 space-y-3 hover:bg-white/[0.08] transition-all"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-extrabold text-white">
                              {book.departmentName || book.department.toUpperCase()}
                            </span>
                            <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-orange-500/20 text-orange-300 font-bold border border-orange-500/30">
                              {formatBookSemesterLabel(book)}
                            </span>
                            <span className="text-xs text-slate-400">
                              ({book.scheme})
                            </span>
                          </div>

                          <div className="text-xs text-slate-300 flex items-center gap-2">
                            <span>Submitted by HOD: <strong className="text-white">{book.hodName}</strong></span>
                            <span>•</span>
                            <span>{book.mergedSyllabusData?.length || 0} subjects included</span>
                          </div>

                          <div className="text-[11px] text-slate-400">
                            {book.submittedToAdminAt
                              ? `Submitted: ${new Date(book.submittedToAdminAt).toLocaleString()}`
                              : `Created: ${new Date(book.createdAt).toLocaleString()}`}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          {book.status === 'approved_by_admin' && (
                            <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                              ✓ Officially Approved & Published
                            </span>
                          )}
                          {book.status === 'submitted_to_admin' && (
                            <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                              ⏳ Awaiting Institutional Approval
                            </span>
                          )}
                          {book.status === 'revision_requested' && (
                            <span className="px-3 py-1 rounded-full text-xs font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40">
                              ⚠ Revision Requested
                            </span>
                          )}
                          {book.status === 'draft' && (
                            <span className="px-3 py-1 rounded-full text-xs font-bold bg-slate-500/20 text-slate-300 border border-slate-500/40">
                              Draft
                            </span>
                          )}

                          {book.status !== 'approved_by_admin' && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedBook(book);
                                setAdminRemarks(book.adminRemarks || '');
                              }}
                              className="px-4 py-2 rounded-xl text-xs font-bold bg-orange-500 hover:bg-orange-600 text-white flex items-center gap-1.5 shadow transition-all cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Inspect & Review</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteBook(book)}
                            disabled={deletingBookId === book._id}
                            title="Delete"
                            aria-label="Delete"
                            className="p-2 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {book.adminRemarks && (
                        <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-[11px] text-amber-200">
                          <strong>Admin Feedback:</strong> {book.adminRemarks}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* ADMIN BOOK INSPECTION MODAL */}
        {selectedBook && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm overflow-y-auto">
            <div className="bg-slate-900 border border-white/20 rounded-3xl max-w-5xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden text-white">
              {/* Modal Header */}
              <div className="p-5 border-b border-white/10 flex items-center justify-between bg-slate-950/60">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-orange-500 text-white">
                      {formatBookSemesterLabel(selectedBook)}
                    </span>
                    <h3 className="text-lg font-black text-white">
                      {selectedBook.departmentName || selectedBook.department.toUpperCase()} • Syllabus Book
                    </h3>
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Compiled by HOD {selectedBook.hodName} • Scheme: {selectedBook.scheme}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedBook(null)}
                  className="p-2 text-slate-400 hover:text-white rounded-xl"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body: Complete Book Preview */}
              <div className="flex-1 overflow-y-auto p-6 space-y-8 bg-slate-900 text-slate-800">
                {/* 1. Pre-Content Preview Card */}
                <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow space-y-6">
                  <div className="text-center space-y-2 border-b border-slate-100 pb-6">
                    <img src="/sdmcet-logo.png" alt="SDMCET" className="w-16 h-16 mx-auto object-contain" />
                    <h4 className="text-base font-extrabold text-slate-900">
                      Shri Dharmasthala Manjunatheshwara College of Engineering & Technology, Dharwad
                    </h4>
                    <p className="text-xs font-bold text-orange-600">
                      Department of {(selectedBook.departmentName || selectedBook.department).toUpperCase()}
                    </p>
                  </div>

                  {/* Vision & Mission Display */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                      <strong className="block text-slate-800 mb-1">College Vision:</strong>
                      <p className="text-slate-600">{selectedBook.preContent?.collegeVision || 'Not specified'}</p>
                    </div>
                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                      <strong className="block text-slate-800 mb-1">College Mission:</strong>
                      <p className="text-slate-600">{selectedBook.preContent?.collegeMission || 'Not specified'}</p>
                    </div>
                    <div className="p-3.5 bg-orange-50/50 rounded-xl border border-orange-200">
                      <strong className="block text-orange-900 mb-1">Department Vision:</strong>
                      <p className="text-slate-600">{selectedBook.preContent?.deptVision || 'Not specified'}</p>
                    </div>
                    <div className="p-3.5 bg-orange-50/50 rounded-xl border border-orange-200">
                      <strong className="block text-orange-900 mb-1">Department Mission:</strong>
                      <p className="text-slate-600">{selectedBook.preContent?.deptMission || 'Not specified'}</p>
                    </div>
                  </div>
                </div>

                {/* 2. Course Syllabi Rendered sequentially */}
                <div className="space-y-6">
                  <h4 className="text-sm font-bold text-white uppercase tracking-wider">
                    Included Course Syllabi ({selectedBook.mergedSyllabusData?.length || 0})
                  </h4>
                  {selectedBook.mergedSyllabusData?.map((courseData, i) => (
                    <div key={i} className="bg-white rounded-2xl p-4 shadow border border-slate-200">
                      <SyllabusDocument
                        course={courseData}
                        footerLeft={`${Number(courseData?.semester) > 0 ? `Semester ${courseData.semester}` : formatBookSemesterLabel(selectedBook)} • ${selectedBook.departmentName || selectedBook.department.toUpperCase()}`}
                        editable={false}
                      />
                    </div>
                  ))}
                </div>

                {/* 3. Admin Decision Remarks Input */}
                <div className="bg-slate-800 rounded-2xl p-4 border border-white/10 space-y-2 text-white">
                  <label className="block text-xs font-bold text-slate-300">
                    Admin Approval Remarks / Feedback to HOD:
                  </label>
                  <input
                    type="text"
                    value={adminRemarks}
                    onChange={(e) => setAdminRemarks(e.target.value)}
                    placeholder="e.g. Approved for official college publication! OR Please align credits in Scheme Table."
                    className="w-full p-3 bg-slate-900 border border-white/20 rounded-xl text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>

              {/* Modal Footer Actions */}
              <div className="p-4 border-t border-white/10 bg-slate-950/70 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => handleReviewBook(selectedBook._id, 'reject')}
                  disabled={bookActionLoading}
                  className="px-4 py-2.5 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <XCircle className="w-4 h-4" />
                  <span>Request Changes from HOD</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleReviewBook(selectedBook._id, 'approve')}
                  disabled={bookActionLoading}
                  className="px-5 py-2.5 bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-600 hover:to-green-700 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-lg transition-all cursor-pointer"
                >
                  <CheckCircle className="w-4 h-4" />
                  <span>Approve & Officially Publish</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* CHANGE DEPARTMENT HOD MODAL */}
        {changeHodModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm overflow-y-auto">
            <div className="bg-slate-900 border border-white/20 rounded-3xl max-w-lg w-full flex flex-col shadow-2xl overflow-hidden text-white">
              {/* Modal Header */}
              <div className="p-5 border-b border-white/10 flex items-center justify-between bg-slate-950/60">
                <div>
                  <h3 className="text-base font-bold text-white">Change Department HOD</h3>
                  <p className="text-xs text-slate-400 mt-0.5">{changeHodModal.department}</p>
                </div>
                <button
                  type="button"
                  onClick={closeChangeHodModal}
                  disabled={changeHodSubmitting}
                  className="p-2 text-slate-400 hover:text-white rounded-xl cursor-pointer disabled:opacity-50"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-5 space-y-4 text-xs">
                {/* Department & Current HOD Summary */}
                <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-1.5">
                  <div>
                    <span className="text-slate-400">Department: </span>
                    <strong className="text-white">{hodCandidatesData?.department || changeHodModal.department}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400">Current HOD: </span>
                    {(() => {
                      const activeHod = hodCandidatesData?.currentHod || changeHodModal.currentHodUser;
                      return activeHod ? (
                        <strong className="text-amber-300">
                          {activeHod.name} ({activeHod.email})
                        </strong>
                      ) : (
                        <span className="text-slate-300">None assigned</span>
                      );
                    })()}
                  </div>
                </div>

                {/* Handover Warning Counts */}
                {!hodCandidatesLoading &&
                  hodCandidatesData &&
                  (hodCandidatesData.draftOrPendingBooksCount > 0 ||
                    hodCandidatesData.pendingFacultyRequestsCount > 0) && (
                    <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-200 space-y-1">
                      <div className="flex items-center gap-1.5 font-bold text-amber-300">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>Department Handover Notice</span>
                      </div>
                      {hodCandidatesData.draftOrPendingBooksCount > 0 && (
                        <p>
                          • Current HOD has <strong>{hodCandidatesData.draftOrPendingBooksCount}</strong> draft or pending
                          syllabus book(s) (draft / submitted to admin).
                        </p>
                      )}
                      {hodCandidatesData.pendingFacultyRequestsCount > 0 && (
                        <p>
                          • This department has <strong>{hodCandidatesData.pendingFacultyRequestsCount}</strong> pending
                          faculty registration request(s).
                        </p>
                      )}
                    </div>
                  )}

                {hodCandidatesError && (
                  <div className="p-3 rounded-xl bg-red-500/20 border border-red-500/40 text-red-200 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-300 shrink-0" />
                    <span>{hodCandidatesError}</span>
                  </div>
                )}

                {/* Candidate Dropdown or Empty State */}
                {hodCandidatesLoading ? (
                  <p className="text-slate-400 py-3 text-center">Loading eligible approved faculty...</p>
                ) : hodCandidatesData && (!hodCandidatesData.candidates || hodCandidatesData.candidates.length === 0) ? (
                  <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 text-slate-300 text-center font-semibold">
                    No approved faculty in this department yet
                  </div>
                ) : hodCandidatesData?.candidates?.length > 0 ? (
                  <div className="space-y-1.5">
                    <label className="block font-semibold text-slate-300">
                      Select New HOD (Approved Faculty)
                    </label>
                    <select
                      value={selectedNewHodId}
                      onChange={(e) => setSelectedNewHodId(e.target.value)}
                      disabled={changeHodSubmitting}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/20 text-white text-xs focus:outline-none focus:ring-2 focus:ring-orange-500 focus:bg-slate-800"
                    >
                      <option value="" className="text-slate-900 bg-white">
                        -- Select a faculty member --
                      </option>
                      {hodCandidatesData.candidates.map((c) => (
                        <option key={c.id} value={c.id} className="text-slate-900 bg-white">
                          {c.name} ({c.email})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}

                {/* Required Immediate Effect Note */}
                <div className="p-3 rounded-xl bg-white/5 border border-white/10 text-slate-300">
                  The current HOD will become Faculty. This takes effect immediately.
                </div>
              </div>

              {/* Modal Footer */}
              <div className="p-4 border-t border-white/10 bg-slate-950/70 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={closeChangeHodModal}
                  disabled={changeHodSubmitting}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/20 text-slate-200 border border-white/20 transition-all cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmChangeHod}
                  disabled={
                    changeHodSubmitting ||
                    hodCandidatesLoading ||
                    !hodCandidatesData?.candidates?.length ||
                    !selectedNewHodId
                  }
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-orange-500 hover:bg-orange-600 text-white shadow transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {changeHodSubmitting ? 'Changing...' : 'Confirm'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}