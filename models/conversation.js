const mongoose = require("mongoose");

const conversationSchema = new mongoose.Schema(
    {
        type: {
            type: String,
            enum: ["direct", "group"],
            default: "direct"
        },
        name: {
            type: String,
            trim: true,
            maxlength: 100,
            default: ""
        },
        description: {
            type: String,
            trim: true,
            maxlength: 300,
            default: ""
        },
        participants: {
            type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
            required: true,
            index: true
        },
        admins: {
            type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
            default: []
        },
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },
        directKey: {
            type: String,
            unique: true,
            sparse: true
        },
        lastMessageText: {
            type: String,
            default: ""
        },
        lastMessageSenderId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },
        lastMessageAt: {
            type: Date,
            default: Date.now,
            index: true
        },
        unreadCounts: {
            type: mongoose.Schema.Types.Mixed,
            default: {}
        }
    },
    { timestamps: true }
);

conversationSchema.index({ participants: 1, lastMessageAt: -1 });

module.exports = mongoose.model("Conversation", conversationSchema);
