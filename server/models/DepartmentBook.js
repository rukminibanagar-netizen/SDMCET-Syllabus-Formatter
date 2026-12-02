const mongoose = require('mongoose');

const departmentBookSchema = new mongoose.Schema(
  {
    category: { type: String, enum: ['ug', 'pg'], default: 'ug' },
    department: { type: String, required: true, trim: true },
    departmentName: { type: String, default: '' },
    scheme: { type: String, required: true },
    schemeId: { type: String, default: '' },
    academicYear: { type: String, default: '' },
    year: { type: Number, default: 1 },
    semester: { type: Number, required: true },
    semesters: { type: [Number], default: [] },
    isYearWise: { type: Boolean, default: false },
    hodId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    hodName: { type: String, default: '' },
    preContent: {
      collegeVision: { type: String, default: '' },
      collegeMission: { type: String, default: '' },
      deptVision: { type: String, default: '' },
      deptMission: { type: String, default: '' },
      peos: { type: [String], default: [] },
      pos: { type: [String], default: [] },
      psos: { type: [String], default: [] },
      bosMembers: { type: [String], default: [] },
      schemeNote: { type: String, default: '' },
      scheme2026: { type: mongoose.Schema.Types.Mixed },
    },
    courseSubmissions: [
      { type: mongoose.Schema.Types.ObjectId, ref: 'SyllabusSubmission' },
    ],
    mergedSyllabusData: { type: Array, default: [] },
    importedCommon: {
      type: [
        {
          submissionId: { type: mongoose.Schema.Types.ObjectId, ref: 'SyllabusSubmission' },
          courseCode: { type: String, trim: true },
          ownerDepartment: { type: String, trim: true },
        },
      ],
      default: [],
    },
    status: {
      type: String,
      enum: ['draft', 'submitted_to_admin', 'approved_by_admin', 'revision_requested'],
      default: 'draft',
    },
    adminRemarks: { type: String, default: '' },
    submittedToAdminAt: { type: Date },
    approvedByAdminAt: { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.model('DepartmentBook', departmentBookSchema);
