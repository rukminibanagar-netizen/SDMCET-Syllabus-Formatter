/**
 * Backfill CourseAssignment records for existing faculty SyllabusSubmission documents.
 *
 * Run from the project root (one-time, idempotent):
 *   node server/scripts/backfillAssignments.js
 */
const dns = require('dns');
dns.setServers(['8.8.8.8', '8.8.4.4']);
require('dotenv').config({ path: 'server/.env' });
const mongoose = require('mongoose');

const SyllabusSubmission = require('../models/SyllabusSubmission');
const CourseAssignment = require('../models/CourseAssignment');
const User = require('../models/User');
const { ALL_DEPARTMENTS, doDepartmentsMatch } = require('../utils/deptHelper');

function resolveCanonicalDepartment(rawDept, category = 'ug') {
  const input = String(rawDept || '').trim();
  if (!input) return { id: '', name: '' };

  const catList = ALL_DEPARTMENTS.filter((d) =>
    category === 'pg' ? d.id.startsWith('pg-') : !d.id.startsWith('pg-')
  );

  const matchInCat = catList.find(
    (d) =>
      doDepartmentsMatch(d.id, input) ||
      doDepartmentsMatch(d.name, input) ||
      doDepartmentsMatch(d.code, input)
  );
  if (matchInCat) return { id: matchInCat.id, name: matchInCat.name };

  const matchAny = ALL_DEPARTMENTS.find(
    (d) =>
      doDepartmentsMatch(d.id, input) ||
      doDepartmentsMatch(d.name, input) ||
      doDepartmentsMatch(d.code, input)
  );
  if (matchAny) return { id: matchAny.id, name: matchAny.name };

  return { id: input.toLowerCase(), name: input };
}

(async () => {
  try {
    if (!process.env.MONGO_URI) {
      require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
    }
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB.');

    const [submissions, approvedHods] = await Promise.all([
      SyllabusSubmission.find({}).populate('facultyId', 'name email role department'),
      User.find({ role: 'hod', status: 'approved' }).select('_id name email department'),
    ]);

    let processed = 0;
    let upserted = 0;
    let skippedNonFaculty = 0;

    for (const sub of submissions) {
      processed += 1;
      let facultyUser = sub.facultyId;
      if (facultyUser && typeof facultyUser !== 'object') {
        facultyUser = await User.findById(facultyUser).select('name email role department');
      }

      if (!facultyUser || facultyUser.role !== 'faculty') {
        skippedNonFaculty += 1;
        continue;
      }

      const category = sub.category === 'pg' ? 'pg' : 'ug';
      const resolvedDept = resolveCanonicalDepartment(
        sub.department || sub.departmentName || facultyUser.department,
        category
      );
      const schemeId = String(sub.schemeId || '').trim();
      const scheme = String(sub.scheme || (schemeId ? `${schemeId} Scheme` : '2022 Scheme')).trim();
      const semester = Number(sub.semester);
      const courseCode = String(sub.courseCode || '').trim().toUpperCase();
      if (!resolvedDept.id || !semester || !courseCode) {
        continue;
      }

      const hod = approvedHods.find(
        (h) =>
          doDepartmentsMatch(h.department, resolvedDept.id) ||
          doDepartmentsMatch(h.department, resolvedDept.name)
      );

      const rawCredits = sub.syllabusData?.credits;
      const credits =
        rawCredits !== undefined && rawCredits !== '' && rawCredits !== null && !isNaN(Number(rawCredits))
          ? Number(rawCredits)
          : undefined;

      const filter = {
        department: resolvedDept.id,
        targetBranch: sub.targetBranch || '',
        category,
        schemeId,
        semester,
        courseCode,
      };

      const res = await CourseAssignment.updateOne(
        filter,
        {
          $setOnInsert: {
            category,
            department: resolvedDept.id,
            departmentName: sub.departmentName || resolvedDept.name || resolvedDept.id,
            targetBranch: sub.targetBranch || '',
            targetBranchName: sub.targetBranchName || '',
            scheme,
            schemeId,
            year: Number(sub.year) || Math.ceil(semester / 2) || 1,
            semester,
            courseCode,
            courseTitle: String(sub.courseTitle || courseCode).trim(),
            ltp: sub.syllabusData?.ltp ? String(sub.syllabusData.ltp).trim() : '',
            credits,
            facultyId: facultyUser._id,
            facultyName: facultyUser.name || sub.facultyName || '',
            facultyEmail: facultyUser.email || sub.facultyEmail || '',
            assignedBy: hod ? hod._id : undefined,
            assignedByName: hod ? hod.name : '',
            seenByFaculty: true,
          },
        },
        { upsert: true }
      );

      if (res.upsertedCount > 0) {
        upserted += 1;
      }
    }

    console.log(
      `Backfill complete. Processed: ${processed}, Created: ${upserted}, Skipped (non-faculty): ${skippedNonFaculty}.`
    );
    process.exit(0);
  } catch (err) {
    console.error('Backfill error:', err);
    process.exit(1);
  }
})();
