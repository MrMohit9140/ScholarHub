const mongoose = require('mongoose');

const ADAPTER_TYPES = [
  'rss',
  'json_api',
  'university_portal',
  'gov_portal',
  'manual_feed',
];

const opportunitySourceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Source name is required'],
      trim: true,
      maxlength: 160,
    },
    adapterType: {
      type: String,
      enum: ADAPTER_TYPES,
      required: true,
    },
    sourceUrl: {
      type: String,
      required: [true, 'Source URL is required'],
      trim: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    fetchIntervalMinutes: {
      type: Number,
      min: 15,
      max: 10080,
      default: 360,
    },
    defaultType: {
      type: String,
      enum: [
        'Scholarship',
        'Internship',
        'Course',
        'Hackathon',
        'Competition',
        'Fellowship',
        'Leadership Program',
      ],
      default: 'Scholarship',
    },
    fieldMapping: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    lastCheckedAt: {
      type: Date,
      default: null,
    },
    lastSuccessAt: {
      type: Date,
      default: null,
    },
    lastStatus: {
      type: String,
      enum: ['never_run', 'success', 'failed'],
      default: 'never_run',
    },
    lastError: {
      type: String,
      default: '',
    },
    itemsImportedCount: {
      type: Number,
      default: 0,
    },
    itemsUpdatedCount: {
      type: Number,
      default: 0,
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

opportunitySourceSchema.index({ isActive: 1, lastCheckedAt: 1 });
opportunitySourceSchema.index({ sourceUrl: 1 }, { unique: true });

opportunitySourceSchema.statics.ADAPTER_TYPES = ADAPTER_TYPES;

module.exports = mongoose.model('OpportunitySource', opportunitySourceSchema);
