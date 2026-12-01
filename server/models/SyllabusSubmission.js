const mongoose = require('mongoose');

const syllabusSubmissionSchema = new mongoose.Schema(
  {
    category: { type: String, enum: ['ug', 'pg'], default: 'ug' },
    department: { type: String, required: true, trim: true },
    departmentName: { type: String, default: '' },
    scheme: { type: String, required: true },
    schemeId: { type: String, default: '' },
    year: { type: Number, default: 1 },
    semester: { type: Number, required: true },
    courseCode: { type: String, required: true, trim: true },
    courseTitle: { type: String, required: true, trim: true },
    facultyId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    facultyName: { type: String, default: '' },
    facultyEmail: { type: String, default: '' },
    syllabusData: { type: mongoose.Schema.Types.Mixed, required: true },
    status: {
      type: String,
      enum: ['draft', 'submitted_to_hod', 'approved_by_hod', 'revision_requested'],
      default: 'draft',
    },
    hodRemarks: { type: String, default: '' },
    submittedAt: { type: Date },
    reviewedAt: { type: Date },
    ownerDepartment: {
      type: String,
      trim: true,
      default: function () {
        return this.department || '';
      },
    },
    isCommon: { type: Boolean, default: false },
    appliesTo: { type: [String], default: [] },
    teachingDeptCode: { type: String, trim: true, default: '' },
    branchVariants: {
      type: [
        {
          departmentId: { type: String, required: true, trim: true },
          courseCode: { type: String, required: true, trim: true, uppercase: true },
          courseTitle: { type: String, required: true, trim: true },
        },
      ],
      default: [],
    },
    reviewerHodId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('SyllabusSubmission', syllabusSubmissionSchema);
