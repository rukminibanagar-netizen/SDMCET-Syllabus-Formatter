import { UG_DEPARTMENTS, PG_DEPARTMENTS } from '../data/departments';

export const ALL_DEPARTMENTS = [
  ...UG_DEPARTMENTS.map((d) => ({ id: d.id, code: d.code, name: d.name })),
  ...PG_DEPARTMENTS.map((d) => ({ id: d.id, code: d.code, name: d.name })),
];

const KNOWN_CANONICAL_IDS = new Set(ALL_DEPARTMENTS.map((d) => d.id.replace(/^pg-/, '')));

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function getCanonicalDeptId(deptStr) {
  if (!deptStr) return '';
  const s = String(deptStr).toLowerCase().trim();
  if (s === 'maths') return 'math';
  // 1. Exact match on id, code, or name
  for (const d of ALL_DEPARTMENTS) {
    if (d.id.toLowerCase() === s || d.code.toLowerCase() === s || d.name.toLowerCase() === s) {
      return d.id.replace(/^pg-/, '');
    }
  }
  // 2a. Full name contained inside input string
  for (const d of ALL_DEPARTMENTS) {
    const dName = d.name.toLowerCase();
    if (s.includes(dName)) {
      return d.id.replace(/^pg-/, '');
    }
  }
  // 2b. Substantial phrase match (>= 8 chars) to avoid collisions like "chem" vs "chemistry"
  if (s.length >= 8) {
    for (const d of ALL_DEPARTMENTS) {
      const dName = d.name.toLowerCase();
      if (dName.includes(s)) {
        return d.id.replace(/^pg-/, '');
      }
    }
  }
  // 3. Escaped token boundary match on code or id
  for (const d of ALL_DEPARTMENTS) {
    const codeRegex = new RegExp('(?:^|[^a-z0-9])' + escapeRegex(d.code.toLowerCase()) + '(?=$|[^a-z0-9])');
    const idRegex = new RegExp('(?:^|[^a-z0-9])' + escapeRegex(d.id.toLowerCase()) + '(?=$|[^a-z0-9])');
    if (codeRegex.test(s) || idRegex.test(s)) {
      return d.id.replace(/^pg-/, '');
    }
  }
  return s;
}

export function doDepartmentsMatch(deptA, deptB) {
  if (!deptA || !deptB) return false;
  const idA = getCanonicalDeptId(deptA);
  const idB = getCanonicalDeptId(deptB);
  if (idA && idB && idA === idB) return true;
  if (KNOWN_CANONICAL_IDS.has(idA) && KNOWN_CANONICAL_IDS.has(idB)) {
    return false;
  }
  const strA = String(deptA).toLowerCase().trim();
  const strB = String(deptB).toLowerCase().trim();
  return strA === strB || strA.includes(strB) || strB.includes(strA);
}
