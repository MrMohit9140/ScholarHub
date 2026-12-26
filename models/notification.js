const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true
        },
        type: {
            type: String,
            enum: [
                "opportunity_match",
                "deadline_reminder",
                "saved_update",
                "application_update",
                "message",
                "community",
                "system"
            ],
            default: "system"
        },
        title: {
            type: String,
            required: true,
            trim: true,
            maxlength: 140
        },
        body: {
            type: String,
            trim: true,
            maxlength: 400,
            default: ""
        },
        link: {
            type: String,
            trim: true,
            default: "/dashboard"
        },
        dedupKey: {
            type: String,
            default: null
        },
        read: {
            type: Boolean,
            default: false,
            index: true
        }
    },
    { timestamps: true }
);

notificationSchema.index({ userId: 1, read: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, dedupKey: 1 }, { sparse: true });

module.exports = mongoose.model("Notification", notificationSchema);
