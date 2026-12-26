const express = require("express");
const mongoose = require("mongoose");
const User = require("../models/users");
const Opportunity = require("../models/opportunity");
const OpportunitySource = require("../models/opportunitySource");
const DiscoveryLog = require("../models/discoveryLog");
const CommunityPost = require("../models/communityPost");
const Report = require("../models/report");
const Application = require("../models/application");
const { requireAdmin, setFlash } = require("../middleware/auth");
const { runDiscoveryPipeline, computeFingerprint, makeSlug } = require("../services/discoveryService");
const { safeUrl } = require("../services/profileService");

const router = express.Router();

router.use("/admin", requireAdmin);

router.get("/admin", async (req, res, next) => {
    try {
        const tab = String(req.query.tab || "overview");
        const [
            totalUsers,
            totalOpps,
            pendingOpps,
            openReports,
            totalApps,
            recentUsers,
            opportunities,
            reviewQueue,
            sources,
            logs,
            reports,
            recentPosts
        ] = await Promise.all([
            User.countDocuments({}),
            Opportunity.countDocuments({ verified: true }),
            Opportunity.countDocuments({ reviewStatus: { $in: ["pending", "flagged"] } }),
            Report.countDocuments({ status: "open" }),
            Application.countDocuments({}),
            User.find({}).select("-password").sort({ createdAt: -1 }).limit(30).lean(),
            Opportunity.find({}).sort({ createdAt: -1 }).limit(40).lean(),
            Opportunity.find({ reviewStatus: { $in: ["pending", "flagged"] } }).sort({ createdAt: -1 }).limit(40).lean(),
            OpportunitySource.find({}).sort({ createdAt: -1 }).lean(),
            DiscoveryLog.find({}).sort({ createdAt: -1 }).limit(20).lean(),
            Report.find({}).populate("reporterId", "name username").sort({ createdAt: -1 }).limit(40).lean(),
            CommunityPost.find({}).populate("authorId", "name username").sort({ createdAt: -1 }).limit(20).lean()
        ]);

        res.render("admin", {
            title: "Admin Console — ScholarHub",
            tab,
            stats: {
                users: totalUsers,
                verifiedOpportunities: totalOpps,
                pendingReview: pendingOpps,
                openReports,
                applications: totalApps,
                dbReady: mongoose.connection.readyState === 1,
                uptimeMinutes: Math.round(process.uptime() / 60),
                memoryMB: Math.round(process.memoryUsage().rss / 1024 / 1024)
            },
            users: recentUsers,
            opportunities,
            reviewQueue,
            sources,
            logs,
            reports,
            posts: recentPosts
        });
    } catch (err) {
        return next(err);
    }
});

// Add opportunity manually
router.post("/admin/opportunities", async (req, res, next) => {
    try {
        const title = String(req.body.title || "").trim();
        const provider = String(req.body.provider || "").trim();
        const officialLink = safeUrl(req.body.officialLink);
        const description = String(req.body.description || "").trim();

        if (!title || !provider || !officialLink || !description) {
            setFlash(req, "error", "Title, provider, description, and valid official URL are required.");
            return res.redirect("/admin?tab=opportunities");
        }

        const splitList = v => String(v || "").split(",").map(s => s.trim()).filter(Boolean);
        const deadline = req.body.deadline ? new Date(req.body.deadline) : null;

        await Opportunity.create({
            title,
            slug: makeSlug(title),
            type: req.body.type || "scholarship",
            provider,
            description,
            benefitSummary: String(req.body.benefitSummary || "").trim(),
            amount: req.body.amount ? Number(req.body.amount) : null,
            educationLevels: splitList(req.body.educationLevels),
            fields: splitList(req.body.fields),
            states: splitList(req.body.states).length ? splitList(req.body.states) : ["All India"],
            categories: splitList(req.body.categories).length ? splitList(req.body.categories) : ["All"],
            maxIncome: req.body.maxIncome ? Number(req.body.maxIncome) : null,
            minPercentage: req.body.minPercentage ? Number(req.body.minPercentage) : 0,
            deadline: deadline && !Number.isNaN(deadline.getTime()) ? deadline : null,
            officialLink,
            source: "Admin Manual Entry",
            fingerprint: computeFingerprint(title, provider, officialLink),
            verified: req.body.verified === "on",
            reviewStatus: req.body.verified === "on" ? "approved" : "pending",
            featured: req.body.featured === "on",
            createdBy: req.session.userId
        });

        setFlash(req, "success", `Added opportunity "${title}".`);
        return res.redirect("/admin?tab=opportunities");
    } catch (err) {
        if (err && err.code === 11000) {
            setFlash(req, "error", "An opportunity with the same title, provider, and official link already exists.");
            return res.redirect("/admin?tab=opportunities");
        }
        return next(err);
    }
});

// Approve / Reject / Delete opportunity
router.post("/admin/opportunities/:id/review", async (req, res, next) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.redirect("/admin?tab=review");
        const action = req.body.action;
        if (action === "approve") {
            await Opportunity.findByIdAndUpdate(req.params.id, { verified: true, reviewStatus: "approved", reviewNotes: "Verified by admin." });
            setFlash(req, "success", "Opportunity verified and published.");
        } else if (action === "reject") {
            await Opportunity.findByIdAndUpdate(req.params.id, { verified: false, reviewStatus: "rejected", reviewNotes: String(req.body.note || "Rejected by admin.") });
            setFlash(req, "success", "Opportunity rejected.");
        } else if (action === "feature") {
            const opp = await Opportunity.findById(req.params.id);
            if (opp) {
                opp.featured = !opp.featured;
                await opp.save();
                setFlash(req, "success", opp.featured ? "Marked as featured." : "Removed from featured.");
            }
        }
        return res.redirect(req.get("referer") || "/admin?tab=review");
    } catch (err) {
        return next(err);
    }
});

router.post("/admin/opportunities/:id/delete", async (req, res, next) => {
    try {
        if (mongoose.Types.ObjectId.isValid(req.params.id)) {
            await Opportunity.deleteOne({ _id: req.params.id });
            setFlash(req, "success", "Opportunity deleted.");
        }
        return res.redirect("/admin?tab=opportunities");
    } catch (err) {
        return next(err);
    }
});

// Discovery sources CRUD & manual trigger
router.post("/admin/sources", async (req, res, next) => {
    try {
        const name = String(req.body.name || "").trim();
        const url = safeUrl(req.body.url);
        const kind = ["rss", "json_api", "html_feed", "manual"].includes(req.body.kind) ? req.body.kind : "rss";
        if (!name || !url) {
            setFlash(req, "error", "Valid source name and URL required.");
            return res.redirect("/admin?tab=discovery");
        }
        await OpportunitySource.create({
            name,
            url,
            kind,
            defaultType: req.body.defaultType || "scholarship",
            providerName: String(req.body.providerName || name).trim(),
            termsNote: String(req.body.termsNote || "").trim(),
            verified: req.body.verified === "on",
            enabled: true
        });
        setFlash(req, "success", `Added discovery source "${name}".`);
        return res.redirect("/admin?tab=discovery");
    } catch (err) {
        if (err && err.code === 11000) {
            setFlash(req, "error", "That source URL already exists.");
            return res.redirect("/admin?tab=discovery");
        }
        return next(err);
    }
});

router.post("/admin/discovery/run", async (req, res, next) => {
    try {
        const result = await runDiscoveryPipeline();
        const inserted = result.results.reduce((s, r) => s + r.insertedCount, 0);
        const failed = result.results.filter(r => r.status === "failed").length;
        setFlash(
            req,
            failed > 0 ? "warning" : "success",
            `Discovery complete: ${result.sourcesProcessed} sources checked, ${inserted} new items queued, ${result.expiredCount} marked expired, ${failed} unavailable.`
        );
        return res.redirect("/admin?tab=discovery");
    } catch (err) {
        return next(err);
    }
});

// User moderation
router.post("/admin/users/:id/suspend", async (req, res, next) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.redirect("/admin?tab=users");
        if (req.params.id === req.session.userId.toString()) {
            setFlash(req, "error", "You cannot suspend your own admin account.");
            return res.redirect("/admin?tab=users");
        }
        const user = await User.findById(req.params.id);
        if (user) {
            user.isSuspended = !user.isSuspended;
            user.suspensionReason = user.isSuspended ? String(req.body.reason || "Policy violation.") : "";
            await user.save();
            setFlash(req, "success", user.isSuspended ? `Suspended @${user.username}.` : `Reinstated @${user.username}.`);
        }
        return res.redirect("/admin?tab=users");
    } catch (err) {
        return next(err);
    }
});

// Reports resolution
router.post("/admin/reports/:id/resolve", async (req, res, next) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.redirect("/admin?tab=reports");
        const status = ["resolved", "dismissed", "reviewed"].includes(req.body.status) ? req.body.status : "resolved";
        const report = await Report.findById(req.params.id);
        if (report) {
            report.status = status;
            report.resolutionNote = String(req.body.note || "").trim();
            report.resolvedBy = req.session.userId;
            report.resolvedAt = new Date();
            await report.save();

            if (req.body.hideTarget === "on" && report.targetType === "post" && mongoose.Types.ObjectId.isValid(report.targetId)) {
                await CommunityPost.findByIdAndUpdate(report.targetId, { isHidden: true });
            }
            setFlash(req, "success", `Report marked ${status}.`);
        }
        return res.redirect("/admin?tab=reports");
    } catch (err) {
        return next(err);
    }
});

// Hide/restore post
router.post("/admin/posts/:id/toggle", async (req, res, next) => {
    try {
        if (mongoose.Types.ObjectId.isValid(req.params.id)) {
            const post = await CommunityPost.findById(req.params.id);
            if (post) {
                post.isHidden = !post.isHidden;
                await post.save();
                setFlash(req, "success", post.isHidden ? "Post hidden." : "Post restored.");
            }
        }
        return res.redirect("/admin?tab=reports");
    } catch (err) {
        return next(err);
    }
});

module.exports = router;
