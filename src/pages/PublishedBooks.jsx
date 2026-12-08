import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { API_URL } from '../api';
import { UG_DEPARTMENTS, PG_DEPARTMENTS } from '../data/departments';
import { SCHEMES, SEMESTER_COUNT } from '../data/schemes';
import MergedSyllabusBook from '../components/MergedSyllabusBook';
import { BookOpen, AlertCircle, Filter, RefreshCw, CheckCircle2 } from 'lucide-react';

export default function PublishedBooks() {
  const { user } = useAuth();
  const token = localStorage.getItem('token');

  const [category, setCategory] = useState('ug');
  const [selectedDeptId, setSelectedDeptId] = useState('cse');
  const [selectedYear, setSelectedYear] = useState(3);
  const [selectedScheme, setSelectedScheme] = useState(SCHEMES[0]?.id || '2022');

  const [book, setBook] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const departments = category === 'pg' ? PG_DEPARTMENTS : UG_DEPARTMENTS;
  const maxYear = Math.ceil((SEMESTER_COUNT[category] || 8) / 2);
  const currentDept = departments.find((d) => d.id === selectedDeptId) || departments[0];

  const fetchPublishedBook = async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        category,
        department: selectedDeptId,
        year: String(selectedYear),
        schemeId: selectedScheme,
      });
      const res = await fetch(
        `${API_URL}/syllabus/published?${params.toString()}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );
      if (!res.ok) {
        throw new Error('Failed to load published syllabus book.');
      }
      const data = await res.json();
      setBook(data);
    } catch (err) {
      console.error(err);
      setError(err.message || 'Error fetching syllabus.');
      setBook(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPublishedBook();
  }, [category, selectedDeptId, selectedYear, selectedScheme]);

  return (
    <div className="space-y-6 pb-20">
      {/* Top Filter Bar (hidden on print) */}
      <div className="no-print bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h1 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
              <BookOpen className="w-6 h-6 text-orange-600" />
              <span>Officially Published Syllabus Books</span>
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Browse, view, and print approved SDMCET Board of Studies year-wise curriculum books across all departments.
            </p>
          </div>

          <button
            type="button"
            onClick={fetchPublishedBook}
            className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {/* Filter Selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* 1. Category */}
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Programme</label>
            <div className="flex rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs">
              <button
                type="button"
                onClick={() => {
                  setCategory('ug');
                  setSelectedDeptId(UG_DEPARTMENTS[0].id);
                }}
                className={`flex-1 py-1.5 rounded-lg font-bold transition-all ${
                  category === 'ug' ? 'bg-white text-orange-600 shadow-xs' : 'text-slate-600'
                }`}
              >
                UG (B.E.)
              </button>
              <button
                type="button"
                onClick={() => {
                  setCategory('pg');
                  setSelectedDeptId(PG_DEPARTMENTS[0].id);
                  const maxPgYear = Math.ceil((SEMESTER_COUNT.pg || 4) / 2);
                  if (selectedYear > maxPgYear) {
                    setSelectedYear(1);
                  }
                }}
                className={`flex-1 py-1.5 rounded-lg font-bold transition-all ${
                  category === 'pg' ? 'bg-white text-orange-600 shadow-xs' : 'text-slate-600'
                }`}
              >
                PG (M.Tech)
              </button>
            </div>
          </div>

          {/* 2. Department */}
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Department</label>
            <select
              value={selectedDeptId}
              onChange={(e) => setSelectedDeptId(e.target.value)}
              className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
            >
              {departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name} ({dept.code})
                </option>
              ))}
            </select>
          </div>

          {/* 3. Year (Year-wise syllabus copies only) */}
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Year</label>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
            >
              {Array.from({ length: maxYear }, (_, idx) => idx + 1).map((yr) => (
                <option key={yr} value={yr}>
                  Year {yr} (Sem {yr * 2 - 1} &amp; {yr * 2})
                </option>
              ))}
            </select>
          </div>

          {/* 4. Scheme */}
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Scheme</label>
            <select
              value={selectedScheme}
              onChange={(e) => setSelectedScheme(e.target.value)}
              className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
            >
              {SCHEMES.map((scheme) => (
                <option key={scheme.id} value={scheme.id}>
                  {scheme.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Content Area */}
      {loading ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-xs text-slate-500 space-y-3 max-w-2xl mx-auto shadow-sm">
          <RefreshCw className="w-8 h-8 text-orange-500 animate-spin mx-auto" />
          <p>Loading approved syllabus book...</p>
        </div>
      ) : error ? (
        <div className="bg-white rounded-3xl border border-rose-200 p-8 text-center text-xs text-rose-700 space-y-2 max-w-2xl mx-auto shadow-sm">
          <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
          <p className="font-bold">{error}</p>
        </div>
      ) : book && book.mergedSyllabusData && book.mergedSyllabusData.length > 0 ? (
        <MergedSyllabusBook
          book={book}
          myDept={currentDept}
          preContent={book.preContent}
          selectedYear={selectedYear}
        />
      ) : (
        <div className="no-print bg-white rounded-3xl border border-slate-200 p-12 text-center text-xs text-slate-500 space-y-3 max-w-2xl mx-auto shadow-sm">
          <BookOpen className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="text-sm font-extrabold text-slate-800">
            No Published Syllabus Book Found
          </h3>
          <p className="max-w-md mx-auto leading-relaxed">
            The official year-wise curriculum book for <strong>{currentDept?.name}</strong> Year {selectedYear} (Sem {selectedYear * 2 - 1} &amp; {selectedYear * 2}) ({selectedScheme} Scheme) has not been approved and published by the administrator yet.
          </p>
          <div className="pt-2 text-[11px] text-slate-400">
            Once the respective Department HOD compiles the submissions and the Institutional Administrator approves them, the complete syllabus book will appear here.
          </div>
        </div>
      )}
    </div>
  );
}
