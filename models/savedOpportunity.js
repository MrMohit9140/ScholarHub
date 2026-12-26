const mongoose = require("mongoose");

const savedOpportunitySchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },
        opportunityId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Opportunity",
            required: true
        },
        notes: {
            type: String,
            trim: true,
            maxlength: 500,
            default: ""
        }
    },
    { timestamps: true }
);

savedOpportunitySchema.index({ userId: 1, opportunityId: 1 }, { unique: true });
savedOpportunitySchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model("SavedOpportunity", savedOpportunitySchema);
