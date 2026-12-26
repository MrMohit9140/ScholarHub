const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100
        },

        username: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            lowercase: true,
            maxlength: 50,
            match: [/^[a-z0-9_.]{3,50}$/, "Username must be 3-50 chars using lowercase letters, numbers, dots, or underscores."]
        },

        email: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            lowercase: true,
            maxlength: 150
        },

        password: {
            type: String,
            required: true
        },

        role: {
            type: String,
            enum: ["student", "admin"],
            default: "student"
        },

        profileCompleted: {
            type: Boolean,
            default: false
        },

        // Public community info (non-sensitive)
        bio: {
            type: String,
            trim: true,
            maxlength: 300,
            default: ""
        },

        field: {
            type: String,
            trim: true,
            maxlength: 120,
            default: ""
        },

        institution: {
            type: String,
            trim: true,
            maxlength: 160,
            default: ""
        },

        publicInterests: {
            type: [String],
            default: []
        },

        showInCommunity: {
            type: Boolean,
            default: true
        },

        // Moderation & account health
        isSuspended: {
            type: Boolean,
            default: false
        },

        suspensionReason: {
            type: String,
            default: ""
        },

        lastSeenAt: {
            type: Date,
            default: Date.now
        },

        // Secure password reset
        resetPasswordTokenHash: {
            type: String,
            default: null
        },

        resetPasswordExpiresAt: {
            type: Date,
            default: null
        },

        // Notification preferences
        notificationPreferences: {
            matchedOpportunities: { type: Boolean, default: true },
            deadlines: { type: Boolean, default: true },
            savedUpdates: { type: Boolean, default: true },
            applications: { type: Boolean, default: true },
            messages: { type: Boolean, default: true },
            community: { type: Boolean, default: true }
        }
    },
    {
        timestamps: true
    }
);

userSchema.index({ name: "text", username: "text", field: "text", bio: "text" });
userSchema.index({ role: 1, isSuspended: 1 });
userSchema.index({ resetPasswordTokenHash: 1 }, { sparse: true });

module.exports = mongoose.model("User", userSchema);
