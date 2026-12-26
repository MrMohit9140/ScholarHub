const mongoose = require("mongoose");

const opportunitySourceSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true
        },
        url: {
            type: String,
            required: true,
            trim: true,
            unique: true
        },
        kind: {
            type: String,
            enum: ["rss", "json_api", "html_feed", "manual"],
            required: true
        },
        defaultType: {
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
            default: "scholarship"
        },
        providerName: {
            type: String,
            trim: true,
            default: ""
        },
        enabled: {
            type: Boolean,
            default: true
        },
        autoApprove: {
            type: Boolean,
            default: false
        },
        termsNote: {
            type: String,
            default: ""
        },
        status: {
            type: String,
            enum: ["healthy", "warning", "unavailable", "untested"],
            default: "untested"
        },
        lastRunAt: {
            type: Date,
            default: null
        },
        lastSuccessAt: {
            type: Date,
            default: null
        },
        lastError: {
            type: String,
            default: ""
        },
        itemsFoundLastRun: {
            type: Number,
            default: 0
        },
        verified: {
            type: Boolean,
            default: false
        }
    },
    { timestamps: true }
);

module.exports = mongoose.model("OpportunitySource", opportunitySourceSchema);
