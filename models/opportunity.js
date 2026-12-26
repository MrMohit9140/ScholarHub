const mongoose = require("mongoose");

const opportunitySchema = new mongoose.Schema(
    {
        title: {
            type: String,
            required: true,
            trim: true,
            maxlength: 220
        },

        slug: {
            type: String,
            trim: true,
            lowercase: true,
            index: true,
            sparse: true
        },

        type: {
            type: String,
            enum: [
                "scholarship",
                "internship",
                "course",
                "competition",
                "hackathon",
                "fellowship",
                "research",
                "leadership"
            ],
            required: true,
            index: true
        },

        provider: {
            type: String,
            required: true,
            trim: true,
            maxlength: 160
        },

        description: {
            type: String,
            required: true,
            trim: true
        },

        eligibilitySummary: {
            type: String,
            trim: true,
            default: ""
        },

        benefitSummary: {
            type: String,
            trim: true,
            default: ""
        },

        amount: {
            type: Number,
            default: null,
            min: 0
        },

        currency: {
            type: String,
            default: "INR"
        },

        educationLevels: { type: [String], default: [] },

        fields: { type: [String], default: [] },

        courses: { type: [String], default: [] },

        states: { type: [String], default: [] },

        location: {
            type: String,
            trim: true,
            default: "All India"
        },

        institutionTypes: { type: [String], default: [] },

        categories: { type: [String], default: [] },

        tags: { type: [String], default: [] },

        minPercentage: {
            type: Number,
            default: 0,
            min: 0,
            max: 100
        },

        minCGPA: {
            type: Number,
            default: 0,
            min: 0,
            max: 10
        },

        maxIncome: {
            type: Number,
            default: null,
            min: 0
        },

        specialEligibility: {
            disabilityRequired: { type: Boolean, default: false },
            firstGenerationOnly: { type: Boolean, default: false },
            girlStudentOnly: { type: Boolean, default: false },
            ruralOnly: { type: Boolean, default: false },
            minorityOnly: { type: Boolean, default: false },
            defenceWardOnly: { type: Boolean, default: false },
            orphanOnly: { type: Boolean, default: false },
            singleParentOnly: { type: Boolean, default: false }
        },

        startDate: Date,

        deadline: {
            type: Date,
            index: true
        },

        officialLink: {
            type: String,
            required: true,
            trim: true
        },

        requiredDocuments: { type: [String], default: [] },

        // Source & verification tracking
        source: {
            type: String,
            trim: true,
            default: "Manual Entry"
        },

        sourceId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "OpportunitySource",
            default: null
        },

        sourceUrl: {
            type: String,
            trim: true,
            default: ""
        },

        fingerprint: {
            type: String,
            unique: true,
            sparse: true
        },

        verified: {
            type: Boolean,
            default: false,
            index: true
        },

        reviewStatus: {
            type: String,
            enum: ["approved", "pending", "flagged", "rejected"],
            default: "pending",
            index: true
        },

        reviewNotes: {
            type: String,
            default: ""
        },

        lastCheckedAt: {
            type: Date,
            default: Date.now
        },

        isExpired: {
            type: Boolean,
            default: false,
            index: true
        },

        featured: {
            type: Boolean,
            default: false,
            index: true
        },

        viewCount: {
            type: Number,
            default: 0
        },

        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        }
    },
    {
        timestamps: true
    }
);

opportunitySchema.index({
    title: "text",
    provider: "text",
    description: "text",
    fields: "text",
    tags: "text"
});
opportunitySchema.index({ verified: 1, isExpired: 1, type: 1, deadline: 1 });
opportunitySchema.index({ reviewStatus: 1, createdAt: -1 });

module.exports = mongoose.model("Opportunity", opportunitySchema);
