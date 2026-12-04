const mongoose = require('mongoose');

const conversationSchema = new mongoose.Schema(
  {
    participants: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
      },
    ],
    conversationType: {
      type: String,
      enum: ['private', 'group'],
      required: true,
    },
    privateKey: {
      type: String,
      default: undefined,
    },
    groupName: {
      type: String,
      trim: true,
      maxlength: 80,
      default: '',
    },
    groupDescription: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    groupAdmins: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    lastMessage: {
      text: { type: String, default: '' },
      senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      createdAt: { type: Date, default: null },
    },
    unreadCounts: {
      type: Map,
      of: Number,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

conversationSchema.index({ participants: 1, updatedAt: -1 });
conversationSchema.index({ conversationType: 1, updatedAt: -1 });
conversationSchema.index({ privateKey: 1 }, { unique: true, sparse: true });

conversationSchema.statics.buildPrivateKey = function buildPrivateKey(userIdA, userIdB) {
  return [String(userIdA), String(userIdB)].sort().join('_');
};

module.exports = mongoose.model('Conversation', conversationSchema);
