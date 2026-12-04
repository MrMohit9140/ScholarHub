const mongoose = require('mongoose');

const OPPORTUNITY_TYPES = [
  'Scholarship',
  'Internship',
  'Course',
  'Hackathon',
  'Competition',
  'Fellowship',
  'Leadership Program',
];

const VERIFICATION_STATUSES = [
  'Discovered',
  'Pending Review',
  'Verified',
  'Rejected',
  'Expired',
];

const opportunitySchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Opportunity title is required'],
      trim: true,
      maxlength: [200, 'Title cannot exceed 200 characters'],
    },
    provider: {
      type: String,
      required: [true, 'Provider name is required'],
      trim: true,
      maxlength: [160, 'Provider cannot exceed 160 characters'],
    },
    type: {
      type: String,
      required: true,
      enum: OPPORTUNITY_TYPES,
      default: 'Scholarship',
    },
    category: {
      type: String,
      trim: true,
      maxlength: 100,
      default: 'General',
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
      maxlength: 5000,
    },
    amountOrBenefit: {
      type: String,
      trim: true,
      maxlength: 200,
      default: '',
    },
    eligibility: {
      educationLevels: { type: [String], default: [] },
      courses: { type: [String], default: [] },
      fields: { type: [String], default: [] },
      states: { type: [String], default: [] },
      categories: { type: [String], default: [] },
      minPercentage: { type: Number, min: 0, max: 100, default: null },
      minCgpa: { type: Number, min: 0, max: 10, default: null },
      maxFamilyIncome: { type: Number, min: 0, default: null },
      genders: { type: [String], default: [] },
      disabilityEligible: { type: Boolean, default: false },
      specialCriteria: { type: [String], default: [] },
      summary: { type: String, trim: true, maxlength: 1000, default: '' },
    },
    requiredDocuments: {
      type: [String],
      default: [],
    },
    applicationStartDate: {
      type: Date,
      default: null,
    },
    deadline: {
      type: Date,
      default: null,
    },
    officialApplyUrl: {
      type: String,
      required: [true, 'Official application URL is required'],
      trim: true,
    },
    sourceInfo: {
      sourceId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'OpportunitySource',
        default: null,
      },
      sourceName: { type: String, trim: true, default: 'Admin Entry' },
      sourceUrl: { type: String, trim: true, default: '' },
      externalId: { type: String, trim: true, default: '' },
      discoveredAt: { type: Date, default: null },
      lastCheckedAt: { type: Date, default: null },
      lastUpdatedAt: { type: Date, default: null },
      syncError: { type: String, default: '' },
      contentHash: { type: String, default: '' },
    },
    verificationStatus: {
      type: String,
      enum: VERIFICATION_STATUSES,
      default: 'Pending Review',
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    isFeatured: {
      type: Boolean,
      default: false,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

opportunitySchema.index(
  {
    title: 'text',
    provider: 'text',
    description: 'text',
    category: 'text',
    'eligibility.courses': 'text',
    'eligibility.fields': 'text',
  },
  {
    weights: {
      title: 5,
      provider: 3,
      category: 2,
      'eligibility.courses': 2,
      description: 1,
    },
  }
);

opportunitySchema.index({ verificationStatus: 1, type: 1, deadline: 1 });
opportunitySchema.index({ verificationStatus: 1, isFeatured: -1, createdAt: -1 });
opportunitySchema.index({ 'eligibility.educationLevels': 1 });
opportunitySchema.index({ 'eligibility.states': 1 });
opportunitySchema.index({ 'eligibility.categories': 1 });
opportunitySchema.index(
  { 'sourceInfo.sourceId': 1, 'sourceInfo.externalId': 1 },
  { sparse: true }
);
opportunitySchema.index({ officialApplyUrl: 1 });

opportunitySchema.statics.OPPORTUNITY_TYPES = OPPORTUNITY_TYPES;
opportunitySchema.statics.VERIFICATION_STATUSES = VERIFICATION_STATUSES;

module.exports = mongoose.model('Opportunity', opportunitySchema);
