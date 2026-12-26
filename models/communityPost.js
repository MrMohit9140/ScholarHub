const mongoose = require("mongoose");

const communityPostSchema = new mongoose.Schema(
    {
        authorId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true
        },
        title: {
            type: String,
            trim: true,
            maxlength: 180,
            default: ""
        },
        content: {
            type: String,
            required: true,
            trim: true,
            maxlength: 3000
        },
        category: {
            type: String,
            enum: [
                "General",
                "Scholarships",
                "Internships",
                "Study Tips",
                "Competitions",
                "Questions",
                "Wins"
            ],
            default: "General",
            index: true
        },
        tags: {
            type: [String],
            default: []
        },
        likes: {
            type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
            default: []
        },
        commentsCount: {
            type: Number,
            default: 0
        },
        isHidden: {
            type: Boolean,
            default: false,
            index: true
        }
    },
    { timestamps: true }
);

communityPostSchema.index({ createdAt: -1 });
communityPostSchema.index({ title: "text", content: "text", tags: "text" });

module.exports = mongoose.model("CommunityPost", communityPostSchema);
