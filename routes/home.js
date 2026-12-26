const express = require("express");
const mongoose = require("mongoose");
const User = require("../models/users");
const Opportunity = require("../models/opportunity");
const CommunityPost = require("../models/communityPost");
const Application = require("../models/application");
const { toPublicUser } = require("../services/profileService");

const router = express.Router();

router.get("/health", (req, res) => {
    const dbState = mongoose.connection.readyState;
    const states = { 0: "disconnected", 1: "connected", 2: "connecting", 3: "disconnecting" };
    const healthy = dbState === 1;
    res.status(healthy ? 200 : 503).json({
        status: healthy ? "ok" : "degraded",
        service: "ScholarHub",
        database: states[dbState] || "unknown",
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString()
    });
});

async function renderHome(req, res, next) {
    try {
        const [
            totalStudents,
            totalOpportunities,
            totalApplications,
            categoryAgg,
            featuredOpportunities,
            recentCommunityUsers,
            recentPosts
        ] = await Promise.all([
            User.countDocuments({ isSuspended: false }),
            Opportunity.countDocuments({ verified: true, isExpired: false }),
            Application.countDocuments({}),
            Opportunity.aggregate([
                { $match: { verified: true, isExpired: false } },
                { $group: { _id: "$type", count: { $sum: 1 } } }
            ]),
            Opportunity.find({ verified: true, isExpired: false })
                .sort({ featured: -1, createdAt: -1 })
                .limit(6)
                .lean(),
            User.find({ showInCommunity: true, isSuspended: false })
                .sort({ createdAt: -1 })
                .limit(6)
                .select("name username bio field institution publicInterests role createdAt lastSeenAt")
                .lean(),
            CommunityPost.find({ isHidden: false })
                .sort({ createdAt: -1 })
                .limit(3)
                .populate("authorId", "name username field")
                .lean()
        ]);

        const categoryCounts = {};
        for (const c of categoryAgg) {
            categoryCounts[c._id] = c.count;
        }

        res.render("home", {
            title: "ScholarHub — Discover Scholarships, Internships & Opportunities",
            stats: {
                students: totalStudents,
                opportunities: totalOpportunities,
                categories: Object.keys(categoryCounts).length,
                applications: totalApplications
            },
            categoryCounts,
            featuredOpportunities,
            users: recentCommunityUsers.map(toPublicUser),
            recentPosts
        });
    } catch (err) {
        return next(err);
    }
}

router.get("/", renderHome);
router.get("/home", renderHome);

router.get("/terms", (req, res) => {
    res.render("legal", { title: "Terms & Conditions — ScholarHub", kind: "terms" });
});

router.get("/privacy", (req, res) => {
    res.render("legal", { title: "Privacy Policy — ScholarHub", kind: "privacy" });
});

module.exports = router;
