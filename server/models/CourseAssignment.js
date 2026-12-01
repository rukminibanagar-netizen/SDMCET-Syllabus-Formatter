const mongoose = require('mongoose');

const courseAssignmentSchema = new mongoose.Schema(
  {
    category: { type: String, enum: ['ug', 'pg'], default: 'ug' },
    department: { type: String, required: true, trim: true },
    departmentName: { type: String, default: '', trim: true },
    scheme: { type: String, required: true, trim: true },
    schemeId: { type: String, default: '', trim: true },
    year: { type: Number, default: 1 },
    semester: { type: Number, required: true },
    courseCode: { type: String, required: true, trim: true, uppercase: true },
    courseTitle: { type: String, required: true, trim: true },
    ltp: { type: String, trim: true, default: '' },
    credits: { type: Number },
    facultyId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    facultyName: { type: String, default: '', trim: true },
    facultyEmail: { type: String, default: '', lowercase: true, trim: true },
    assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    assignedByName: { type: String, default: '', trim: true },
    seenByFaculty: { type: Boolean, default: false },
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
    facultyDepartment: { type: String, trim: true, default: '' },
    isCrossDepartment: { type: Boolean, default: false },
    reviewerHodId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

courseAssignmentSchema.index(
  { department: 1, category: 1, schemeId: 1, semester: 1, courseCode: 1 },
  { unique: true }
);

module.exports = mongoose.model('CourseAssignment', courseAssignmentSchema);
