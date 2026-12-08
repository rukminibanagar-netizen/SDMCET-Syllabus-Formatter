import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, GraduationCap, Home, Info, HelpCircle, LogOut, ClipboardList } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { API_URL } from '../api';

export default function Navbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const [unseenCount, setUnseenCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const token = localStorage.getItem('token');

    if (user?.role === 'faculty' && token) {
      fetch(`${API_URL}/syllabus/my-assignments`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((res) => (res.ok ? res.json() : []))
        .then((data) => {
          if (!cancelled && Array.isArray(data)) {
            setUnseenCount(data.filter((a) => a.isNew).length);
          }
        })
        .catch(() => {});
    } else {
      setUnseenCount(0);
    }

    const handleAssignmentsSeen = () => {
      if (!cancelled) setUnseenCount(0);
    };
    window.addEventListener('assignments-seen', handleAssignmentsSeen);

    return () => {
      cancelled = true;
      window.removeEventListener('assignments-seen', handleAssignmentsSeen);
    };
  }, [user?.role, location.pathname]);

  // Hide on login & terms pages
  if (['/', '/login', '/signup', '/terms', '/admin'].includes(location.pathname)) {
    return null;
  }

  const isActive = (path) => location.pathname === path;

  return (
    <header className="no-print sticky top-0 z-50 bg-slate-900/85 backdrop-blur-md border-b border-white/10 text-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          
          {/* Logo */}
          <Link to="/home" className="flex items-center gap-3 no-underline group">
            <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center shadow-md p-1 group-hover:scale-105 transition-transform overflow-hidden">
              <img src="/sdmcet-logo.png" alt="SDMCET Logo" className="w-full h-full object-contain" />
            </div>
            <div>
              <div className="font-extrabold text-white text-base sm:text-lg leading-tight tracking-tight">
                SDMCET <span className="text-orange-400 font-semibold">Syllabus Formatter</span>
              </div>
              <div className="text-[10px] text-slate-400 font-medium tracking-wider uppercase">
                Autonomous Curriculum Engineering
              </div>
            </div>
          </Link>

          {/* Navigation Items */}
          <nav className="hidden md:flex items-center gap-1">
            <Link
              to="/home"
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                isActive('/home')
                  ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
                  : 'text-slate-300 hover:text-white hover:bg-white/10'
              }`}
            >
              <Home className="w-4 h-4" /> Home
            </Link>

            {user?.role === 'faculty' && (
              <Link
                to="/home"
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                  isActive('/home')
                    ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                <ClipboardList className="w-4 h-4" />
                <span>My Subjects</span>
                {unseenCount > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-orange-500 text-white leading-none">
                    {unseenCount}
                  </span>
                )}
              </Link>
            )}

            {/* UG and PG are only for faculty to author course syllabi */}
            {(!user?.role || user?.role === 'faculty') && (
              <>
                <Link
                  to="/ug"
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                    location.pathname.startsWith('/ug')
                      ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <GraduationCap className="w-4 h-4" /> UG (12 Departments)
                </Link>

                <Link
                  to="/pg"
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                    location.pathname.startsWith('/pg')
                      ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <GraduationCap className="w-4 h-4" /> PG (6 Programmes)
                </Link>

                <Link
                  to="/published"
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                    isActive('/published')
                      ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <BookOpen className="w-4 h-4" /> Published Books
                </Link>
              </>
            )}

            <Link
              to="/about"
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                isActive('/about')
                  ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
                  : 'text-slate-300 hover:text-white hover:bg-white/10'
              }`}
            >
              <Info className="w-4 h-4" /> About
            </Link>

            <Link
              to="/help"
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                isActive('/help')
                  ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
                  : 'text-slate-300 hover:text-white hover:bg-white/10'
              }`}
            >
              <HelpCircle className="w-4 h-4" /> Help
            </Link>

            {user?.role === 'hod' && (
              <Link
                to="/hod"
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors ${
                  isActive('/hod')
                    ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
                    : 'text-amber-300 hover:text-white hover:bg-white/10'
                }`}
              >
                <BookOpen className="w-4 h-4" /> HOD Console
              </Link>
            )}

            {user?.role === 'admin' && (
              <Link
                to="/admin"
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors ${
                  isActive('/admin')
                    ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
                    : 'text-orange-400 hover:text-white hover:bg-white/10'
                }`}
              >
                Admin Hub
              </Link>
            )}
          </nav>

          {/* User Signout */}
          <div className="flex items-center gap-3">
            <div className="hidden sm:block text-right">
              <div className="text-xs font-bold text-white">{user?.name || 'Faculty / Author'}</div>
              <div className="text-[10px] text-slate-400">SDMCET Dharwad</div>
            </div>
            <button
              onClick={() => {
                signOut();
                navigate('/login');
              }}
              title="Sign Out"
              className="p-2 rounded-xl text-slate-400 hover:text-red-400 hover:bg-white/10 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>

        </div>
      </div>
    </header>
  );
}