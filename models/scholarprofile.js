const mongoose = require("mongoose");

const studentProfileSchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            unique: true
        },

        personal: {
            dateOfBirth: Date,

            gender: {
                type: String,
                enum: ["Male", "Female", "Other", "Prefer not to say", ""],
                default: ""
            },

            state: { type: String, trim: true, default: "" },
            district: { type: String, trim: true, default: "" },

            nationality: {
                type: String,
                default: "Indian",
                trim: true
            },

            disability: {
                type: Boolean,
                default: false
            },

            minority: {
                type: Boolean,
                default: false
            }
        },

        education: {
            level: {
                type: String,
                enum: [
                    "School",
                    "Class 11-12",
                    "Diploma",
                    "Undergraduate",
                    "Postgraduate",
                    "PhD",
                    ""
                ],
                default: ""
            },

            course: { type: String, trim: true, default: "" },

            field: { type: String, trim: true, default: "" },

            specialization: { type: String, trim: true, default: "" },

            institution: { type: String, trim: true, default: "" },

            institutionType: {
                type: String,
                enum: [
                    "Government",
                    "Private",
                    "Government Aided",
                    "Other",
                    ""
                ],
                default: ""
            },

            year: { type: Number, min: 1, max: 10 },

            academicYear: { type: String, trim: true, default: "" },

            percentage: {
                type: Number,
                min: 0,
                max: 100
            },

            cgpa: {
                type: Number,
                min: 0,
                max: 10
            }
        },

        financial: {
            incomeRange: { type: String, trim: true, default: "" },

            incomeAmount: {
                type: Number,
                min: 0
            },

            incomeCertificateAvailable: {
                type: Boolean,
                default: false
            }
        },

        eligibility: {
            category: {
                type: String,
                enum: [
                    "General",
                    "EWS",
                    "OBC",
                    "SC",
                    "ST",
                    "Other",
                    "Prefer not to say",
                    ""
                ],
                default: ""
            },

            firstGenerationStudent: {
                type: Boolean,
                default: false
            },

            singleParent: {
                type: Boolean,
                default: false
            },

            orphan: {
                type: Boolean,
                default: false
            },

            defenceWard: {
                type: Boolean,
                default: false
            },

            girlStudent: {
                type: Boolean,
                default: false
            },

            ruralStudent: {
                type: Boolean,
                default: false
            },

            hosteller: {
                type: Boolean,
                default: false
            }
        },

        interests: {
            type: [String],
            default: []
        }
    },
    {
        timestamps: true
    }
);

studentProfileSchema.index({ "education.level": 1, "personal.state": 1 });

module.exports = mongoose.model("StudentProfile", studentProfileSchema);
