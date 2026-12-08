// Exactly 12 UG Departments (B.E.) under SDMCET
export const UG_DEPARTMENTS = [
  {
    id: "cse",
    code: "CSE",
    name: "Computer Science & Engineering",
    degree: "B.E.",
    icon: "Code",
    description: "Department of Computer Science and Engineering",
    activeScheme: "2022 Scheme (Autonomous)"
  },
  {
    id: "ise",
    code: "ISE",
    name: "Information Science & Engineering",
    degree: "B.E.",
    icon: "Database",
    description: "Department of Information Science and Engineering",
    activeScheme: "2022 Scheme (Autonomous)"
  },
  {
    id: "ece",
    code: "ECE",
    name: "Electronics & Communication Engineering",
    degree: "B.E.",
    icon: "Cpu",
    description: "Department of Electronics and Communication Engineering",
    activeScheme: "2022 Scheme (Autonomous)"
  },
  {
    id: "eee",
    code: "EEE",
    name: "Electrical & Electronics Engineering",
    degree: "B.E.",
    icon: "Zap",
    description: "Department of Electrical and Electronics Engineering",
    activeScheme: "2022 Scheme (Autonomous)"
  },
  {
    id: "me",
    code: "ME",
    name: "Mechanical Engineering",
    degree: "B.E.",
    icon: "Cog",
    description: "Department of Mechanical Engineering",
    activeScheme: "2022 Scheme (Autonomous)"
  },
  {
    id: "cv",
    code: "CV",
    name: "Civil Engineering",
    degree: "B.E.",
    icon: "Building",
    description: "Department of Civil Engineering",
    activeScheme: "2022 Scheme (Autonomous)"
  },
  {
    id: "aiml",
    code: "AIML",
    name: "Artificial Intelligence & Machine Learning",
    degree: "B.E.",
    icon: "BrainCircuit",
    description: "Department of Artificial Intelligence and Machine Learning",
    activeScheme: "2022 Scheme (Autonomous)"
  },
  {
    id: "chem",
    code: "CHEM",
    name: "Chemical Engineering",
    degree: "B.E.",
    icon: "FlaskConical",
    description: "Department of Chemical Engineering",
    activeScheme: "2022 Scheme (Autonomous)"
  },
  {
    id: "math",
    code: "MATH",
    name: "Mathematics",
    degree: "B.E.",
    icon: "Sigma",
    description: "Department of Mathematics",
    activeScheme: "2022 Scheme (Autonomous)"
  },
  {
    id: "phy",
    code: "PHY",
    name: "Physics",
    degree: "B.E.",
    icon: "Atom",
    description: "Department of Physics",
    activeScheme: "2022 Scheme (Autonomous)"
  },
  {
    id: "chemistry",
    code: "CHY",
    name: "Chemistry",
    degree: "B.E.",
    icon: "FlaskRound",
    description: "Department of Chemistry",
    activeScheme: "2022 Scheme (Autonomous)"
  },
  {
    id: "uhv",
    code: "UHV",
    name: "Universal Human Values",
    degree: "B.E.",
    icon: "HeartHandshake",
    description: "Department of Universal Human Values",
    activeScheme: "2022 Scheme (Autonomous)"
  }
];

// Exactly 6 PG Departments / Programmes under SDMCET
export const PG_DEPARTMENTS = [
  {
    id: "pg-cse",
    code: "M.Tech CSE",
    name: "Computer Science & Engineering",
    degree: "M.Tech",
    icon: "Code",
    description: "Post Graduate Department of Computer Science & Engineering",
    activeScheme: "Autonomous PG Scheme"
  },
  {
    id: "pg-de",
    code: "M.Tech DE",
    name: "Digital Electronics",
    degree: "M.Tech",
    icon: "Cpu",
    description: "Post Graduate Department of Digital Electronics",
    activeScheme: "Autonomous PG Scheme"
  },
  {
    id: "pg-pse",
    code: "M.Tech PSE",
    name: "Power System Engineering",
    degree: "M.Tech",
    icon: "Zap",
    description: "Post Graduate Department of Electrical Sciences",
    activeScheme: "Autonomous PG Scheme"
  },
  {
    id: "pg-cads",
    code: "M.Tech CADS",
    name: "Structural Engineering (CADS)",
    degree: "M.Tech",
    icon: "Building",
    description: "Computer Aided Design of Structures (Civil Engg)",
    activeScheme: "Autonomous PG Scheme"
  },
  {
    id: "pg-te",
    code: "M.Tech TE",
    name: "Thermal Engineering",
    degree: "M.Tech",
    icon: "Flame",
    description: "Post Graduate Department of Thermal Engineering",
    activeScheme: "Autonomous PG Scheme"
  },
  {
    id: "pg-mba",
    code: "MBA",
    name: "Master of Business Administration",
    degree: "MBA",
    icon: "BarChart3",
    description: "Department of Management Studies",
    activeScheme: "Autonomous MBA Scheme"
  }
];

export const SCIENCE_HUMANITIES_IDS = ["math", "phy", "chemistry", "uhv"];

export function isBranchTargetedDepartment(id) {
  if (!id) return false;
  const s = String(id).toLowerCase().trim();
  const all = [...UG_DEPARTMENTS, ...PG_DEPARTMENTS];
  const matched = all.find(
    (d) => d.id.toLowerCase() === s || d.code.toLowerCase() === s || d.name.toLowerCase() === s
  );
  return matched ? SCIENCE_HUMANITIES_IDS.includes(matched.id) : SCIENCE_HUMANITIES_IDS.includes(s);
}

export function getAnyDepartmentById(id) {
  if (!id) return null;
  const target = String(id).trim();
  const targetLower = target.toLowerCase();
  const all = [...UG_DEPARTMENTS, ...PG_DEPARTMENTS];
  return (
    all.find((d) => d.id === target) ||
    all.find(
      (d) =>
        d.id.toLowerCase() === targetLower ||
        d.code.toLowerCase() === targetLower ||
        d.name.toLowerCase() === targetLower
    ) ||
    null
  );
}