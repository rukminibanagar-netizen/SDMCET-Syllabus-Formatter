/**
 * Idempotent migration script to move legacy "Basic Sciences & Humanities" (BSH)
 * users, course assignments, syllabus submissions, and department book references
 * into four independent departments:
 *   - Mathematics (math / MATH)
 *   - Physics (phy / PHY)
 *   - Chemistry (chemistry / CHY)
 *   - Universal Human Values (uhv / UHV)
 *
 * Also migrates any shared/common branchVariants & appliesTo records so that
 * existing approved syllabi stay available per target branch without copying
 * across branches in future authoring.
 *
 * Usage:
 *   node server/scripts/migrateBshToFourDepts.js --dry-run
 *   node server/scripts/migrateBshToFourDepts.js
 */
const dns = require('dns');
dns.setServers(['8.8.8.8', '8.8.4.4']);
require('dotenv').config({ path: 'server/.env' });
const mongoose = require('mongoose');

const User = require('../models/User');
const CourseAssignment = require('../models/CourseAssignment');
const SyllabusSubmission = require('../models/SyllabusSubmission');
const DepartmentBook = require('../models/DepartmentBook');
const { ALL_DEPARTMENTS, getCanonicalDeptId, doDepartmentsMatch } = require('../utils/deptHelper');

const FOUR_DEPTS = {
  math: { id: 'math', code: 'MATH', name: 'Mathematics' },
  phy: { id: 'phy', code: 'PHY', name: 'Physics' },
  chemistry: { id: 'chemistry', code: 'CHY', name: 'Chemistry' },
  uhv: { id: 'uhv', code: 'UHV', name: 'Universal Human Values' },
};

function isLegacyBshDept(rawDept) {
  const s = String(rawDept || '').toLowerCase().trim();
  if (!s) return false;
  return (
    s === 'bsh' ||
    s === 'basic sciences & humanities' ||
    s === 'basic science & humanities' ||
    s === 'basic sciences and humanities' ||
    s === 'basic science and humanities' ||
    s === 'basic sciences'
  );
}

function classifySubjectToDept({ courseCode = '', courseTitle = '', category = '' } = {}) {
  const code = String(courseCode || '').trim().toUpperCase();
  const title = String(courseTitle || '').trim().toLowerCase();
  const cat = String(category || '').trim().toUpperCase();

  // 1. Universal Human Values & Humanities
  if (
    /UHV|UHVC|CIP|SFH|HSK|HSMC|HSMS/.test(code) ||
    /universal\s*human\s*values|human\s*values|\buhv\b|professional\s*ethics|constitution\s*of\s*india|indian\s*constitution|social\s*connect|kannada|communicative\s*english|scientific\s*foundations/i.test(
      title
    ) ||
    cat === 'UHV'
  ) {
    return FOUR_DEPTS.uhv;
  }

  // 2. Mathematics
  if (
    /(?:^|\d{2}[A-Z]*)(?:MAT|MTH)|^MAT/i.test(code) ||
    /mathemat|\bmaths?\b|calculus|differential\s*equations|linear\s*algebra|probability|statistics|discrete\s*math|numerical\s*methods|vector\s*calculus|transforms/i.test(
      title
    )
  ) {
    return FOUR_DEPTS.math;
  }

  // 3. Physics
  if (
    /(?:^|\d{2}[A-Z]*)PHY|^PHY/i.test(code) ||
    /\bphysics\b|applied\s*physics|engineering\s*physics|quantum\s*physics|quantum\s*mechanics|lasers?\b|optics\b|semiconductor\s*physics/i.test(
      title
    )
  ) {
    return FOUR_DEPTS.phy;
  }

  // 4. Chemistry
  if (
    /(?:^|\d{2}[A-Z]*)(?:CHY|CHE)|^(?:CHY|CHE)/i.test(code) ||
    /chemistry|applied\s*chemistry|engineering\s*chemistry|electrochemistry|polymer|corrosion|nano\s*materials/i.test(
      title
    )
  ) {
    return FOUR_DEPTS.chemistry;
  }

  return FOUR_DEPTS.uhv;
}

function resolveBranchEntry(rawBranchId) {
  const canonical = getCanonicalDeptId(rawBranchId);
  if (!canonical) return null;
  const meta = ALL_DEPARTMENTS.find(
    (d) => d.id === canonical || d.id === `pg-${canonical}`
  );
  return {
    id: meta ? meta.id : canonical,
    name: meta ? meta.name : String(rawBranchId || canonical).toUpperCase(),
  };
}

function buildTargetEntriesFromLegacyDoc(rawDoc) {
  const variants = Array.isArray(rawDoc.branchVariants) ? rawDoc.branchVariants : [];
  const appliesTo = Array.isArray(rawDoc.appliesTo) ? rawDoc.appliesTo : [];
  const existingTarget = resolveBranchEntry(rawDoc.targetBranch);

  const byBranchId = new Map();
  for (const v of variants) {
    const b = resolveBranchEntry(v?.departmentId);
    if (!b || FOUR_DEPTS[b.id]) continue;
    byBranchId.set(b.id, {
      targetBranch: b.id,
      targetBranchName: b.name,
      courseCode: String(v?.courseCode || rawDoc.courseCode || '').trim().toUpperCase(),
      courseTitle: String(v?.courseTitle || rawDoc.courseTitle || '').trim(),
    });
  }

  for (const rawId of appliesTo) {
    const b = resolveBranchEntry(rawId);
    if (!b || FOUR_DEPTS[b.id] || byBranchId.has(b.id)) continue;
    byBranchId.set(b.id, {
      targetBranch: b.id,
      targetBranchName: b.name,
      courseCode: String(rawDoc.courseCode || '').trim().toUpperCase(),
      courseTitle: String(rawDoc.courseTitle || '').trim(),
    });
  }

  if (byBranchId.size > 0) {
    return Array.from(byBranchId.values());
  }

  if (existingTarget) {
    return [
      {
        targetBranch: existingTarget.id,
        targetBranchName: existingTarget.name,
        courseCode: String(rawDoc.courseCode || '').trim().toUpperCase(),
        courseTitle: String(rawDoc.courseTitle || '').trim(),
      },
    ];
  }

  return [
    {
      targetBranch: '',
      targetBranchName: '',
      courseCode: String(rawDoc.courseCode || '').trim().toUpperCase(),
      courseTitle: String(rawDoc.courseTitle || '').trim(),
    },
  ];
}

function classifyUserDepartment(user, relatedDocs = []) {
  const counts = new Map();
  for (const d of relatedDocs) {
    const cls = classifySubjectToDept({
      courseCode: d.courseCode,
      courseTitle: d.courseTitle,
      category: d.syllabusData?.category,
    });
    counts.set(cls.id, (counts.get(cls.id) || 0) + 1);
  }
  if (counts.size > 0) {
    const bestId = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0][0];
    return FOUR_DEPTS[bestId];
  }

  const hint = `${user?.name || ''} ${user?.email || ''}`.toLowerCase();
  if (/math|mat\b/.test(hint)) return FOUR_DEPTS.math;
  if (/phys|phy\b/.test(hint)) return FOUR_DEPTS.phy;
  if (/chem|chy\b/.test(hint)) return FOUR_DEPTS.chemistry;
  if (/uhv|human\s*val/.test(hint)) return FOUR_DEPTS.uhv;
  return FOUR_DEPTS.math;
}

async function migrateBshData({ dryRun = false, logger = console } = {}) {
  const summary = {
    dryRun,
    indexesUpdated: false,
    submissionsUpdated: 0,
    submissionsSplitCreated: 0,
    assignmentsUpdated: 0,
    assignmentsSplitCreated: 0,
    booksUpdated: 0,
    usersUpdated: 0,
    warnings: [],
  };

  // 1. Update CourseAssignment unique index so same courseCode can exist for multiple target branches
  if (!dryRun) {
    try {
      const existingIndexes = await CourseAssignment.collection.indexes();
      const legacyIdx = existingIndexes.find(
        (idx) => idx.name === 'department_1_category_1_schemeId_1_semester_1_courseCode_1'
      );
      if (legacyIdx) {
        await CourseAssignment.collection.dropIndex(legacyIdx.name);
      }
      await CourseAssignment.syncIndexes();
      summary.indexesUpdated = true;
    } catch (idxErr) {
      summary.warnings.push(`Index sync notice: ${idxErr.message}`);
    }
  }

  const allRawSubmissions = await SyllabusSubmission.collection.find({}).toArray();
  const allRawAssignments = await CourseAssignment.collection.find({}).toArray();

  // Keep per-user BSH docs before migrating so User classification uses their subjects
  const bshDocsByUserId = new Map();
  const trackUserDoc = (uid, doc) => {
    if (!uid) return;
    const key = String(uid);
    if (!bshDocsByUserId.has(key)) bshDocsByUserId.set(key, []);
    bshDocsByUserId.get(key).push(doc);
  };

  // 2. Migrate BSH CourseAssignment records first (so submissions can link assignmentId)
  const assignmentLookupByKey = new Map();
  for (const rawAssign of allRawAssignments) {
    const isBsh =
      isLegacyBshDept(rawAssign.department) ||
      isLegacyBshDept(rawAssign.departmentName) ||
      isLegacyBshDept(rawAssign.ownerDepartment);
    if (!isBsh) continue;

    trackUserDoc(rawAssign.facultyId, rawAssign);
    trackUserDoc(rawAssign.assignedBy, rawAssign);
    trackUserDoc(rawAssign.reviewerHodId, rawAssign);

    const targetDept = classifySubjectToDept({
      courseCode: rawAssign.courseCode,
      courseTitle: rawAssign.courseTitle,
    });
    const targets = buildTargetEntriesFromLegacyDoc(rawAssign);
    const primary = targets[0];

    const primarySet = {
      department: targetDept.id,
      departmentName: targetDept.name,
      ownerDepartment: targetDept.id,
      teachingDeptCode: targetDept.code,
      targetBranch: primary.targetBranch,
      targetBranchName: primary.targetBranchName,
      courseCode: primary.courseCode,
      courseTitle: primary.courseTitle,
      updatedAt: new Date(),
    };

    if (!dryRun) {
      await CourseAssignment.collection.updateOne(
        { _id: rawAssign._id },
        {
          $set: primarySet,
          $unset: { isCommon: 1, appliesTo: 1, branchVariants: 1 },
        }
      );
    }
    summary.assignmentsUpdated += 1;
    assignmentLookupByKey.set(
      `${targetDept.id}::${primary.targetBranch}::${rawAssign.category || 'ug'}::${rawAssign.schemeId || ''}::${rawAssign.semester}::${primary.courseCode}`,
      rawAssign._id
    );

    for (let i = 1; i < targets.length; i += 1) {
      const extra = targets[i];
      const dupFilter = {
        department: targetDept.id,
        targetBranch: extra.targetBranch,
        category: rawAssign.category || 'ug',
        schemeId: rawAssign.schemeId || '',
        semester: rawAssign.semester,
        courseCode: extra.courseCode,
      };
      const existingExtra = await CourseAssignment.collection.findOne(dupFilter);
      if (existingExtra) {
        assignmentLookupByKey.set(
          `${targetDept.id}::${extra.targetBranch}::${rawAssign.category || 'ug'}::${rawAssign.schemeId || ''}::${rawAssign.semester}::${extra.courseCode}`,
          existingExtra._id
        );
        continue;
      }

      const cloned = { ...rawAssign };
      delete cloned._id;
      delete cloned.isCommon;
      delete cloned.appliesTo;
      delete cloned.branchVariants;
      Object.assign(cloned, {
        department: targetDept.id,
        departmentName: targetDept.name,
        ownerDepartment: targetDept.id,
        teachingDeptCode: targetDept.code,
        targetBranch: extra.targetBranch,
        targetBranchName: extra.targetBranchName,
        courseCode: extra.courseCode,
        courseTitle: extra.courseTitle,
        createdAt: rawAssign.createdAt || new Date(),
        updatedAt: new Date(),
      });

      let insertedId = null;
      if (!dryRun) {
        const res = await CourseAssignment.collection.insertOne(cloned);
        insertedId = res.insertedId;
      }
      summary.assignmentsSplitCreated += 1;
      assignmentLookupByKey.set(
        `${targetDept.id}::${extra.targetBranch}::${rawAssign.category || 'ug'}::${rawAssign.schemeId || ''}::${rawAssign.semester}::${extra.courseCode}`,
        insertedId
      );
    }
  }

  // 3. Migrate BSH SyllabusSubmission records (preserving approved syllabi per branch)
  for (const rawSub of allRawSubmissions) {
    const isBsh =
      isLegacyBshDept(rawSub.department) ||
      isLegacyBshDept(rawSub.departmentName) ||
      isLegacyBshDept(rawSub.ownerDepartment);
    if (!isBsh) continue;

    trackUserDoc(rawSub.facultyId, rawSub);
    trackUserDoc(rawSub.reviewerHodId, rawSub);

    const targetDept = classifySubjectToDept({
      courseCode: rawSub.courseCode,
      courseTitle: rawSub.courseTitle,
      category: rawSub.syllabusData?.category,
    });
    const targets = buildTargetEntriesFromLegacyDoc(rawSub);
    const primary = targets[0];

    const resolveAssignmentId = (t) =>
      assignmentLookupByKey.get(
        `${targetDept.id}::${t.targetBranch}::${rawSub.category || 'ug'}::${rawSub.schemeId || ''}::${rawSub.semester}::${t.courseCode}`
      ) || rawSub.assignmentId;

    const primarySyllabusData = {
      ...(rawSub.syllabusData || {}),
      code: primary.courseCode,
      title: primary.courseTitle,
    };

    const primaryAssignId = resolveAssignmentId(primary);
    const primarySet = {
      department: targetDept.id,
      departmentName: targetDept.name,
      ownerDepartment: targetDept.id,
      teachingDeptCode: targetDept.code,
      targetBranch: primary.targetBranch,
      targetBranchName: primary.targetBranchName,
      courseCode: primary.courseCode,
      courseTitle: primary.courseTitle,
      syllabusData: primarySyllabusData,
      updatedAt: new Date(),
      ...(primaryAssignId ? { assignmentId: primaryAssignId } : {}),
    };

    if (!dryRun) {
      await SyllabusSubmission.collection.updateOne(
        { _id: rawSub._id },
        {
          $set: primarySet,
          $unset: { isCommon: 1, appliesTo: 1, branchVariants: 1 },
        }
      );
    }
    summary.submissionsUpdated += 1;

    for (let i = 1; i < targets.length; i += 1) {
      const extra = targets[i];
      const existingSub = await SyllabusSubmission.collection.findOne({
        department: targetDept.id,
        targetBranch: extra.targetBranch,
        category: rawSub.category || 'ug',
        schemeId: rawSub.schemeId || '',
        semester: rawSub.semester,
        courseCode: extra.courseCode,
      });
      if (existingSub) continue;

      const clonedSub = { ...rawSub };
      delete clonedSub._id;
      delete clonedSub.isCommon;
      delete clonedSub.appliesTo;
      delete clonedSub.branchVariants;
      const extraAssignId = resolveAssignmentId(extra);
      Object.assign(clonedSub, {
        department: targetDept.id,
        departmentName: targetDept.name,
        ownerDepartment: targetDept.id,
        teachingDeptCode: targetDept.code,
        targetBranch: extra.targetBranch,
        targetBranchName: extra.targetBranchName,
        courseCode: extra.courseCode,
        courseTitle: extra.courseTitle,
        syllabusData: {
          ...(rawSub.syllabusData || {}),
          code: extra.courseCode,
          title: extra.courseTitle,
        },
        createdAt: rawSub.createdAt || new Date(),
        updatedAt: new Date(),
        ...(extraAssignId ? { assignmentId: extraAssignId } : {}),
      });

      if (!dryRun) {
        await SyllabusSubmission.collection.insertOne(clonedSub);
      }
      summary.submissionsSplitCreated += 1;
    }
  }

  // 4. Clean legacy BSH/common entries inside DepartmentBook records while keeping approved syllabi intact
  const rawBooks = await DepartmentBook.collection.find({}).toArray();
  for (const book of rawBooks) {
    let changed = false;
    const setFields = {};
    const unsetFields = {};

    if (Array.isArray(book.importedCommon) || 'importedCommon' in book) {
      unsetFields.importedCommon = 1;
      changed = true;
    }

    if (Array.isArray(book.mergedSyllabusData)) {
      const nextMerged = book.mergedSyllabusData.map((entry) => {
        if (!entry || typeof entry !== 'object') return entry;
        const hadLegacy =
          isLegacyBshDept(entry.ownerDepartment) ||
          isLegacyBshDept(entry.teachingDeptName) ||
          String(entry.teachingDept || '').toUpperCase() === 'BSH' ||
          'isCommon' in entry;
        if (!hadLegacy) return entry;

        changed = true;
        const cls = classifySubjectToDept({
          courseCode: entry.courseCode || entry.code,
          courseTitle: entry.courseTitle || entry.title,
          category: entry.category,
        });
        const nextEntry = { ...entry };
        delete nextEntry.isCommon;
        if (
          isLegacyBshDept(entry.ownerDepartment) ||
          String(entry.teachingDept || '').toUpperCase() === 'BSH'
        ) {
          nextEntry.ownerDepartment = cls.id;
          nextEntry.teachingDept = cls.code;
          nextEntry.teachingDeptName = cls.name;
          if (!nextEntry.targetBranch && book.department) {
            nextEntry.targetBranch = book.department;
            nextEntry.targetBranchName = book.departmentName || '';
          }
        }
        return nextEntry;
      });
      if (changed) {
        setFields.mergedSyllabusData = nextMerged;
      }
    }

    if (isLegacyBshDept(book.department) || isLegacyBshDept(book.departmentName)) {
      const firstCourse = Array.isArray(book.mergedSyllabusData) ? book.mergedSyllabusData[0] : null;
      const cls = classifySubjectToDept({
        courseCode: firstCourse?.courseCode || firstCourse?.code,
        courseTitle: firstCourse?.courseTitle || firstCourse?.title,
      });
      setFields.department = cls.id;
      setFields.departmentName = cls.name;
      changed = true;
    }

    if (changed) {
      if (!dryRun) {
        const updateOp = {};
        if (Object.keys(setFields).length > 0) updateOp.$set = setFields;
        if (Object.keys(unsetFields).length > 0) updateOp.$unset = unsetFields;
        await DepartmentBook.collection.updateOne({ _id: book._id }, updateOp);
      }
      summary.booksUpdated += 1;
    }
  }

  // 5. Migrate legacy BSH Users (faculty & HODs) and sync reviewerHodId ownership per department
  const allUsers = await User.find({});
  const existingApprovedHodDepts = new Set(
    allUsers
      .filter((u) => u.role === 'hod' && u.status === 'approved' && !isLegacyBshDept(u.department))
      .map((u) => getCanonicalDeptId(u.department))
      .filter(Boolean)
  );

  for (const u of allUsers) {
    if (!isLegacyBshDept(u.department)) continue;

    const docs = bshDocsByUserId.get(String(u._id)) || [];
    let targetDept = classifyUserDepartment(u, docs);

    if (u.role === 'hod' && existingApprovedHodDepts.has(targetDept.id)) {
      const freeDept = Object.values(FOUR_DEPTS).find((d) => !existingApprovedHodDepts.has(d.id));
      if (freeDept) {
        targetDept = freeDept;
      } else {
        summary.warnings.push(
          `Multiple HODs mapped to ${targetDept.name}; please review ${u.email} via Admin.`
        );
      }
    }
    if (u.role === 'hod' && u.status === 'approved') {
      existingApprovedHodDepts.add(targetDept.id);
    }

    if (docs.length === 0) {
      summary.warnings.push(
        `User ${u.email} had no BSH subjects; assigned to ${targetDept.name}.`
      );
    }

    if (!dryRun) {
      u.department = targetDept.name;
      await u.save();

      await CourseAssignment.updateMany(
        { facultyId: u._id, facultyDepartment: { $regex: /^bsh|basic science/i } },
        { $set: { facultyDepartment: targetDept.id } }
      );
    }
    summary.usersUpdated += 1;
  }

  // Ensure reviewerHodId on migrated four-dept assignments/submissions matches that dept's HOD (or is cleared cleanly)
  if (!dryRun) {
    const refreshedHods = await User.find({ role: 'hod', status: 'approved' }).select('_id department');
    for (const deptMeta of Object.values(FOUR_DEPTS)) {
      const deptHod = refreshedHods.find((h) => doDepartmentsMatch(h.department, deptMeta.id)) || null;
      const op = deptHod ? { $set: { reviewerHodId: deptHod._id } } : { $unset: { reviewerHodId: 1 } };
      await Promise.all([
        CourseAssignment.updateMany({ department: deptMeta.id }, op),
        SyllabusSubmission.updateMany({ department: deptMeta.id }, op),
      ]);
    }
  }

  if (logger && typeof logger.log === 'function') {
    logger.log(
      `[BSH Migration${dryRun ? ' DRY RUN' : ''}] Users: ${summary.usersUpdated}, Assignments: ${summary.assignmentsUpdated} updated + ${summary.assignmentsSplitCreated} split, Submissions: ${summary.submissionsUpdated} updated + ${summary.submissionsSplitCreated} split, Books: ${summary.booksUpdated}`
    );
  }

  return summary;
}

if (require.main === module) {
  (async () => {
    try {
      const dryRun = process.argv.includes('--dry-run');
      if (!process.env.MONGO_URI) {
        require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
      }
      await mongoose.connect(process.env.MONGO_URI);
      console.log('Connected to MongoDB.');
      const res = await migrateBshData({ dryRun, logger: console });
      console.log(JSON.stringify(res, null, 2));
      process.exit(0);
    } catch (err) {
      console.error('Migration error:', err);
      process.exit(1);
    }
  })();
}

module.exports = {
  FOUR_DEPTS,
  isLegacyBshDept,
  classifySubjectToDept,
  classifyUserDepartment,
  migrateBshData,
};
