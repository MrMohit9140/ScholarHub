const express = require("express");
const User = require("../models/users");
const StudentProfile = require("../models/scholarprofile");
const Opportunity = require("../models/opportunity");
const SavedOpportunity = require("../models/savedOpportunity");
const Application = require("../models/application");
const Notification = require("../models/notification");
const CommunityPost = require("../models/communityPost");
const calculateMatch = require("../services/matchingService");
const { calculateProfileCompletion } = require("../services/profileService");
const { requireLogin } = require("../middleware/auth");

const router = express.Router();

router.get("/dashboard", requireLogin, async (req, res, next) => {
    try {
        const userId = req.session.userId;
        const now = new Date();

        const [
            user,
            profile,
            opportunities,
            savedRecords,
            applications,
            notifications,
            recentPosts
        ] = await Promise.all([
            User.findById(userId).select("-password").lean(),
            StudentProfile.findOne({ userId }).lean(),
            Opportunity.find({ verified: true, isExpired: false }).sort({ createdAt: -1 }).limit(80).lean(),
            SavedOpportunity.find({ userId }).populate("opportunityId").sort({ createdAt: -1 }).lean(),
            Application.find({ userId }).populate("opportunityId").sort({ updatedAt: -1 }).lean(),
            Notification.find({ userId }).sort({ createdAt: -1 }).limit(6).lean(),
            CommunityPost.find({ isHidden: false }).populate("authorId", "name username field").sort({ createdAt: -1 }).limit(4).lean()
        ]);

        if (!user) {
            req.session.destroy(() => res.redirect("/home/login"));
            return;
        }

        const completion = calculateProfileCompletion(profile);
        const savedIdSet = new Set(savedRecords.filter(s => s.opportunityId).map(s => s.opportunityId._id.toString()));

        const matched = opportunities
            .map(opp => ({
                opportunity: opp,
                match: calculateMatch(profile, opp),
                isSaved: savedIdSet.has(opp._id.toString())
            }))
            .sort((a, b) => b.match.score - a.match.score);

        const recommended = matched.slice(0, 6);
        const recentlyAdded = [...opportunities].slice(0, 4);
        const strongMatchesCount = matched.filter(m => m.match.score >= 70 && m.match.eligibilityStatus !== "not_eligible").length;

        const upcomingDeadlines = opportunities
            .filter(o => o.deadline && new Date(o.deadline) >= now)
            .sort((a, b) => new Date(a.deadline) - new Date(b.deadline))
            .slice(0, 5);

        res.render("dashboard", {
            title: "Dashboard — ScholarHub",
            dashboardUser: user,
            profile,
            completion,
            stats: {
                recommended: strongMatchesCount || opportunities.length,
                saved: savedRecords.filter(s => s.opportunityId).length,
                applications: applications.length,
                unreadNotifications: notifications.filter(n => !n.read).length
            },
            recommended,
            recentlyAdded,
            savedItems: savedRecords.filter(s => s.opportunityId).slice(0, 5),
            applications: applications.filter(a => a.opportunityId).slice(0, 5),
            upcomingDeadlines,
            notifications,
            recentPosts
        });
    } catch (err) {
        return next(err);
    }
});

module.exports = router;
