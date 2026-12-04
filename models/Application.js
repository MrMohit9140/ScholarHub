const mongoose = require('mongoose');

const APPLICATION_STATUSES = [
  'Interested',
  'Planning to Apply',
  'Applied',
  'Under Review',
  'Selected',
  'Rejected',
];

const applicationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    opportunityId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Opportunity',
      required: true,
    },
    status: {
      type: String,
      enum: APPLICATION_STATUSES,
      default: 'Interested',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    appliedAt: {
      type: Date,
      default: null,
    },
    sourceNotice: {
      type: String,
      default: 'Student-maintained tracker',
    },
  },
  {
    timestamps: true,
  }
);

applicationSchema.index({ userId: 1, opportunityId: 1 }, { unique: true });
applicationSchema.index({ userId: 1, status: 1, updatedAt: -1 });

applicationSchema.statics.APPLICATION_STATUSES = APPLICATION_STATUSES;

module.exports = mongoose.model('Application', applicationSchema);
