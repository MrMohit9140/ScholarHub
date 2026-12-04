const mongoose = require('mongoose');

const INTEREST_OPTIONS = [
  'Scholarships',
  'Internships',
  'Courses',
  'Hackathons',
  'Fellowships',
  'Competitions',
  'Leadership Programs',
];

const EDUCATION_LEVELS = [
  'High School',
  'Diploma',
  'Undergraduate',
  'Postgraduate',
  'Doctorate',
  'Other',
];

const CATEGORIES = ['General', 'OBC', 'SC', 'ST', 'EWS', 'Minority', 'Other'];

const INCOME_RANGES = [
  'Below 1 Lakh',
  '1 - 2.5 Lakhs',
  '2.5 - 5 Lakhs',
  '5 - 8 Lakhs',
  'Above 8 Lakhs',
];

const studentProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    isPublic: {
      type: Boolean,
      default: false,
    },
    bio: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    personal: {
      fullName: { type: String, trim: true, maxlength: 100, default: '' },
      dateOfBirth: { type: Date, default: null },
      gender: {
        type: String,
        enum: ['Male', 'Female', 'Non-Binary', 'Prefer not to say', ''],
        default: '',
      },
      state: { type: String, trim: true, maxlength: 80, default: '' },
      district: { type: String, trim: true, maxlength: 80, default: '' },
      city: { type: String, trim: true, maxlength: 80, default: '' },
      category: {
        type: String,
        enum: [...CATEGORIES, ''],
        default: '',
      },
      disabilityStatus: {
        type: String,
        enum: ['None', 'Physical', 'Visual', 'Hearing', 'Other', ''],
        default: '',
      },
    },
    academic: {
      educationLevel: {
        type: String,
        enum: [...EDUCATION_LEVELS, ''],
        default: '',
      },
      degreeCourse: { type: String, trim: true, maxlength: 120, default: '' },
      branchStream: { type: String, trim: true, maxlength: 120, default: '' },
      specialization: { type: String, trim: true, maxlength: 120, default: '' },
      collegeInstitution: { type: String, trim: true, maxlength: 160, default: '' },
      institutionType: {
        type: String,
        enum: ['Government', 'Private', 'Aided', 'Deemed', 'Central University', 'Other', ''],
        default: '',
      },
      currentAcademicYear: { type: Number, min: 1, max: 10, default: null },
      passingYear: { type: Number, min: 1990, max: 2045, default: null },
      percentage: { type: Number, min: 0, max: 100, default: null },
      cgpa: { type: Number, min: 0, max: 10, default: null },
    },
    financial: {
      annualFamilyIncome: { type: Number, min: 0, default: null },
      incomeRange: {
        type: String,
        enum: [...INCOME_RANGES, ''],
        default: '',
      },
      incomeCertificateAvailable: { type: Boolean, default: false },
    },
    additionalEligibility: {
      firstGenerationStudent: { type: Boolean, default: false },
      singleParentFamily: { type: Boolean, default: false },
      orphanStatus: { type: Boolean, default: false },
      defencePersonnelWard: { type: Boolean, default: false },
      ruralBackground: { type: Boolean, default: false },
    },
    interests: {
      type: [String],
      enum: INTEREST_OPTIONS,
      default: [],
    },
    completionPercentage: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

studentProfileSchema.index({ isPublic: 1, completionPercentage: -1 });
studentProfileSchema.index({ 'personal.state': 1 });
studentProfileSchema.index({ 'academic.educationLevel': 1 });
studentProfileSchema.index({ interests: 1 });

studentProfileSchema.statics.INTEREST_OPTIONS = INTEREST_OPTIONS;
studentProfileSchema.statics.EDUCATION_LEVELS = EDUCATION_LEVELS;
studentProfileSchema.statics.CATEGORIES = CATEGORIES;
studentProfileSchema.statics.INCOME_RANGES = INCOME_RANGES;

module.exports = mongoose.model('StudentProfile', studentProfileSchema);
