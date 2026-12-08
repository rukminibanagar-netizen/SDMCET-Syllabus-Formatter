const dns = require('dns');
dns.setServers(['8.8.8.8', '8.8.4.4']);
require('dotenv').config({ path: 'server/.env' });
const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');

const SyllabusSubmission = require('./models/SyllabusSubmission');
const DepartmentBook = require('./models/DepartmentBook');
const User = require('./models/User');

(async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB!');

    // Find or pick a faculty/HOD user
    let hodUser = await User.findOne({ role: 'hod' });
    if (!hodUser) {
      hodUser = await User.findOne({});
    }
    const facultyId = hodUser ? hodUser._id : new mongoose.Types.ObjectId();
    const facultyName = hodUser ? hodUser.name : 'Dr. U. P. Kulkarni (HOD CSE)';
    const facultyEmail = hodUser ? hodUser.email : 'hod.cse@sdmcet.ac.in';

    const coursesData = JSON.parse(
      fs.readFileSync(path.join(__dirname, 'data/all_courses_master.json'), 'utf8')
    );
    console.log(`Seeding ${coursesData.length} master courses into MongoDB...`);

    const sem5Courses = [];
    const sem6Courses = [];

    for (const c of coursesData) {
      const doc = await SyllabusSubmission.findOneAndUpdate(
        {
          courseCode: c.code,
          department: 'cse',
          semester: c.semester,
        },
        {
          category: 'ug',
          department: 'cse',
          departmentName: 'Computer Science & Engineering',
          scheme: '2022 Scheme',
          schemeId: '2022',
          year: Math.ceil(c.semester / 2),
          semester: c.semester,
          courseCode: c.code,
          courseTitle: c.title,
          facultyId,
          facultyName,
          facultyEmail,
          syllabusData: c,
          status: 'approved_by_hod',
          reviewedAt: new Date(),
        },
        { upsert: true, new: true }
      );

      if (c.semester === 5) sem5Courses.push(c);
      else if (c.semester === 6) sem6Courses.push(c);
    }

    console.log(`Seeded ${coursesData.length} courses!`);
    console.log(`Sem 5: ${sem5Courses.length} courses, Sem 6: ${sem6Courses.length} courses.`);

    // Update or create DepartmentBook for Semester 5
    await DepartmentBook.findOneAndUpdate(
      { department: 'cse', semester: 5, schemeId: '2022' },
      {
        category: 'ug',
        department: 'cse',
        departmentName: 'Computer Science & Engineering',
        scheme: '2022 Scheme',
        schemeId: '2022',
        academicYear: '2026-27',
        year: 3,
        semester: 5,
        hodId: facultyId,
        hodName: facultyName,
        mergedSyllabusData: sem5Courses,
        status: 'draft',
      },
      { upsert: true, new: true }
    );
    console.log('Updated DepartmentBook for Semester 5 with all 13 courses.');

    // Update or create DepartmentBook for Semester 6
    await DepartmentBook.findOneAndUpdate(
      { department: 'cse', semester: 6, schemeId: '2022' },
      {
        category: 'ug',
        department: 'cse',
        departmentName: 'Computer Science & Engineering',
        scheme: '2022 Scheme',
        schemeId: '2022',
        academicYear: '2026-27',
        year: 3,
        semester: 6,
        hodId: facultyId,
        hodName: facultyName,
        mergedSyllabusData: sem6Courses,
        status: 'draft',
      },
      { upsert: true, new: true }
    );
    console.log('Updated DepartmentBook for Semester 6 with all 17 courses.');

    process.exit(0);
  } catch (err) {
    console.error('Seeding error:', err);
    process.exit(1);
  }
})();
