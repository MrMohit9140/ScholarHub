const mongoose = require("mongoose");

const APPLICATION_STATUSES = [
    "Interested",
    "Planning",
    "Applied",
    "Under Review",
    "Shortlisted",
    "Selected",
    "Rejected",
    "Withdrawn"
];

const applicationSchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true
        },

        opportunityId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Opportunity",
            default: null
        },

        // Preserved for legacy scholarship documents
        scholarshipId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Scholarship",
            default: null
        },

        status: {
            type: String,
            enum: [...APPLICATION_STATUSES, "Not Applied"],
            default: "Interested",
            index: true
        },

        appliedAt: {
            type: Date,
            default: null
        },

        deadlineSnapshot: {
            type: Date,
            default: null
        },

        notes: {
            type: String,
            trim: true,
            maxlength: 2000,
            default: ""
        },

        history: [
            {
                status: String,
                note: String,
                changedAt: { type: Date, default: Date.now }
            }
        ]
    },
    {
        timestamps: true
    }
);

applicationSchema.index(
    { userId: 1, opportunityId: 1 },
    { unique: true, partialFilterExpression: { opportunityId: { $type: "objectId" } } }
);
applicationSchema.index({ userId: 1, updatedAt: -1 });

module.exports = mongoose.model("Application", applicationSchema);
module.exports.APPLICATION_STATUSES = APPLICATION_STATUSES;
