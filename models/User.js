const mongoose = require('mongoose');
const bcrypt = require('bcrypt');

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      minlength: [2, 'Full name must be at least 2 characters'],
      maxlength: [100, 'Full name cannot exceed 100 characters'],
    },
    username: {
      type: String,
      required: [true, 'Username is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [
        /^[a-z0-9_.-]{3,30}$/,
        'Username must be 3-30 characters and contain only lowercase letters, numbers, dots, underscores, or hyphens',
      ],
    },
    email: {
      type: String,
      required: [true, 'Email address is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email address'],
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ['student', 'admin'],
      default: 'student',
    },
    status: {
      type: String,
      enum: ['active', 'suspended'],
      default: 'active',
    },
    suspensionReason: {
      type: String,
      default: '',
      maxlength: 500,
    },
    isOnline: {
      type: Boolean,
      default: false,
    },
    lastActiveAt: {
      type: Date,
      default: Date.now,
    },
    privacySettings: {
      showOnlineStatus: { type: Boolean, default: true },
      showLastActive: { type: Boolean, default: true },
      allowMessagesFrom: {
        type: String,
        enum: ['everyone', 'community'],
        default: 'everyone',
      },
    },
    notificationPreferences: {
      newMatchingScholarship: { type: Boolean, default: true },
      newVerifiedOpportunity: { type: Boolean, default: true },
      upcomingDeadline: { type: Boolean, default: true },
      newPrivateMessage: { type: Boolean, default: true },
      groupChatMessage: { type: Boolean, default: true },
      applicationReminder: { type: Boolean, default: true },
      profileCompletionReminder: { type: Boolean, default: true },
    },
    blockedUsers: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
  },
  {
    timestamps: true,
  }
);

userSchema.index({ role: 1, status: 1 });
userSchema.index({ fullName: 'text', username: 'text' });

userSchema.methods.comparePassword = function comparePassword(plainPassword) {
  return bcrypt.compare(plainPassword, this.passwordHash);
};

userSchema.statics.hashPassword = async function hashPassword(plainPassword) {
  return bcrypt.hash(plainPassword, 12);
};

module.exports = mongoose.model('User', userSchema);
