const mongoose = require("mongoose");

const reportSchema = new mongoose.Schema(
    {
        reporterId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },
        targetType: {
            type: String,
            enum: ["post", "comment", "user", "message", "opportunity"],
            required: true
        },
        targetId: {
            type: String,
            required: true
        },
        reason: {
            type: String,
            required: true,
            trim: true,
            maxlength: 800
        },
        status: {
            type: String,
            enum: ["open", "reviewed", "resolved", "dismissed"],
            default: "open",
            index: true
        },
        resolutionNote: {
            type: String,
            default: ""
        },
        resolvedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },
        resolvedAt: {
            type: Date,
            default: null
        }
    },
    { timestamps: true }
);

reportSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model("Report", reportSchema);
