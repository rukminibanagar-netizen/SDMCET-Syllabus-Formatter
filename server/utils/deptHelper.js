const SCIENCE_HUMANITIES_IDS = ['math', 'phy', 'chemistry', 'uhv'];

const ALL_DEPARTMENTS = [
  { id: "cse", code: "CSE", name: "Computer Science & Engineering" },
  { id: "ise", code: "ISE", name: "Information Science & Engineering" },
  { id: "ece", code: "ECE", name: "Electronics & Communication Engineering" },
  { id: "eee", code: "EEE", name: "Electrical & Electronics Engineering" },
  { id: "me", code: "ME", name: "Mechanical Engineering" },
  { id: "cv", code: "CV", name: "Civil Engineering" },
  { id: "aiml", code: "AIML", name: "Artificial Intelligence & Machine Learning" },
  { id: "chem", code: "CHEM", name: "Chemical Engineering" },
  { id: "math", code: "MATH", name: "Mathematics" },
  { id: "phy", code: "PHY", name: "Physics" },
  { id: "chemistry", code: "CHY", name: "Chemistry" },
  { id: "uhv", code: "UHV", name: "Universal Human Values" },
  // Exactly 6 PG Departments / Programmes under SDMCET
  { id: "pg-cse", code: "M.Tech CSE", name: "Computer Science & Engineering" },
  { id: "pg-de", code: "M.Tech DE", name: "Digital Electronics" },
  { id: "pg-pse", code: "M.Tech PSE", name: "Power System Engineering" },
  { id: "pg-cads", code: "M.Tech CADS", name: "Structural Engineering (CADS)" },
  { id: "pg-te", code: "M.Tech TE", name: "Thermal Engineering" },
  { id: "pg-mba", code: "MBA", name: "Master of Business Administration" },
];

const KNOWN_CANONICAL_IDS = new Set(ALL_DEPARTMENTS.map((d) => d.id.replace(/^pg-/, '')));

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getCanonicalDeptId(deptStr) {
  if (!deptStr) return '';
  const s = String(deptStr).toLowerCase().trim();
  if (s === 'maths') return 'math';

  // 1. Exact match on id, code, or name
  for (const d of ALL_DEPARTMENTS) {
    if (d.id.toLowerCase() === s || d.code.toLowerCase() === s || d.name.toLowerCase() === s) {
      return d.id.replace(/^pg-/, '');
    }
  }
  // 2a. Full department name contained inside input string (e.g. "Department of Computer Science & Engineering")
  for (const d of ALL_DEPARTMENTS) {
    const dName = d.name.toLowerCase();
    if (s.includes(dName)) {
      return d.id.replace(/^pg-/, '');
    }
  }
  // 2b. Input contained in full department name only for substantial phrases (>= 8 chars) to avoid cross-branch collisions like "chem" vs "chemistry"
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

function doDepartmentsMatch(deptA, deptB) {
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

function isScienceHumanitiesDept(deptStr) {
  if (!deptStr) return false;
  return SCIENCE_HUMANITIES_IDS.includes(getCanonicalDeptId(deptStr));
}

module.exports = {
  ALL_DEPARTMENTS,
  SCIENCE_HUMANITIES_IDS,
  escapeRegex,
  getCanonicalDeptId,
  doDepartmentsMatch,
  isScienceHumanitiesDept,
};
