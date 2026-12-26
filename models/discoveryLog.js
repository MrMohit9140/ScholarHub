const mongoose = require("mongoose");

const discoveryLogSchema = new mongoose.Schema(
    {
        sourceId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "OpportunitySource",
            default: null
        },
        sourceName: {
            type: String,
            required: true
        },
        status: {
            type: String,
            enum: ["success", "partial", "failed", "skipped"],
            required: true
        },
        fetchedCount: { type: Number, default: 0 },
        insertedCount: { type: Number, default: 0 },
        updatedCount: { type: Number, default: 0 },
        duplicateCount: { type: Number, default: 0 },
        flaggedCount: { type: Number, default: 0 },
        expiredCount: { type: Number, default: 0 },
        errorMessage: { type: String, default: "" },
        durationMs: { type: Number, default: 0 }
    },
    { timestamps: true }
);

discoveryLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model("DiscoveryLog", discoveryLogSchema);
