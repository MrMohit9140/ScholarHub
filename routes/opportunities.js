const express = require("express");
const mongoose = require("mongoose");
const Opportunity = require("../models/opportunity");
const StudentProfile = require("../models/scholarprofile");
const SavedOpportunity = require("../models/savedOpportunity");
const Application = require("../models/application");
const { requireLogin, setFlash } = require("../middleware/auth");
const calculateMatch = require("../services/matchingService");
const { escapeRegex } = require("../services/profileService");

const router = express.Router();

const ALLOWED_TYPES = new Set([
    "scholarship", "internship", "course", "competition",
    "hackathon", "fellowship", "research", "leadership"
]);

async function buildOpportunitiesPage(req, res, next, forcedType = null) {
    try {
        const q = String(req.query.q || "").trim().slice(0, 120);
        const typeFilter = forcedType || (ALLOWED_TYPES.has(req.query.type) ? req.query.type : "");
        const levelFilter = String(req.query.level || "").trim();
        const stateFilter = String(req.query.state || "").trim();
        const sort = String(req.query.sort || "match");
        const includeExpired = req.query.expired === "1";
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = 12;

        const filter = { verified: true };
        if (!includeExpired) filter.isExpired = false;
        if (typeFilter) filter.type = typeFilter;
        if (levelFilter) filter.educationLevels = { $in: [levelFilter, "All"] };
        if (stateFilter) filter.states = { $in: [new RegExp(`^${escapeRegex(stateFilter)}$`, "i"), "All India"] };
        if (q) {
            const rx = new RegExp(escapeRegex(q), "i");
            filter.$or = [
                { title: rx },
                { provider: rx },
                { description: rx },
                { fields: rx },
                { tags: rx }
            ];
        }

        const profile = req.session && req.session.userId
            ? await StudentProfile.findOne({ userId: req.session.userId }).lean()
            : null;

        let savedIdSet = new Set();
        let appStatusMap = {};
        if (req.session && req.session.userId) {
            const [saved, apps] = await Promise.all([
                SavedOpportunity.find({ userId: req.session.userId }).select("opportunityId").lean(),
                Application.find({ userId: req.session.userId, opportunityId: { $ne: null } }).select("opportunityId status").lean()
            ]);
            savedIdSet = new Set(saved.map(s => s.opportunityId.toString()));
            for (const a of apps) {
                appStatusMap[a.opportunityId.toString()] = a.status;
            }
        }

        let allOpps = await Opportunity.find(filter).lean();

        let enriched = allOpps.map(opportunity => {
            const match = profile ? calculateMatch(profile, opportunity) : null;
            return {
                opportunity,
                score: match ? match.score : null,
                match,
                isSaved: savedIdSet.has(opportunity._id.toString()),
                applicationStatus: appStatusMap[opportunity._id.toString()] || null
            };
        });

        if (sort === "match" && profile) {
            enriched.sort((a, b) => (b.score || 0) - (a.score || 0));
        } else if (sort === "deadline") {
            enriched.sort((a, b) => {
                const da = a.opportunity.deadline ? new Date(a.opportunity.deadline).getTime() : Number.MAX_SAFE_INTEGER;
                const db = b.opportunity.deadline ? new Date(b.opportunity.deadline).getTime() : Number.MAX_SAFE_INTEGER;
                return da - db;
            });
        } else if (sort === "amount") {
            enriched.sort((a, b) => (b.opportunity.amount || 0) - (a.opportunity.amount || 0));
        } else {
            enriched.sort((a, b) => new Date(b.opportunity.createdAt) - new Date(a.opportunity.createdAt));
        }

        const total = enriched.length;
        const totalPages = Math.max(1, Math.ceil(total / limit));
        const safePage = Math.min(page, totalPages);
        const results = enriched.slice((safePage - 1) * limit, safePage * limit);

        res.render("opportunities", {
            title: forcedType
                ? `${forcedType.charAt(0).toUpperCase() + forcedType.slice(1)}s — ScholarHub`
                : "Discover Opportunities — ScholarHub",
            results,
            hasProfile: Boolean(profile),
            total,
            page: safePage,
            totalPages,
            filters: { q, type: typeFilter, level: levelFilter, state: stateFilter, sort, includeExpired }
        });
    } catch (err) {
        return next(err);
    }
}

// Public & personalized opportunity discovery
router.get("/opportunities", (req, res, next) => buildOpportunitiesPage(req, res, next));
router.get("/internships", (req, res, next) => buildOpportunitiesPage(req, res, next, "internship"));

// Opportunity detail view
router.get("/opportunities/:id", async (req, res, next) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(404).render("default", { title: "Opportunity Not Found" });
        }
        const opportunity = await Opportunity.findById(req.params.id).lean();
        if (!opportunity || (!opportunity.verified && (!req.session || req.session.role !== "admin"))) {
            return res.status(404).render("default", { title: "Opportunity Not Found" });
        }

        // Increment view count asynchronously
        Opportunity.updateOne({ _id: opportunity._id }, { $inc: { viewCount: 1 } }).catch(() => {});

        let match = null;
        let isSaved = false;
        let application = null;
        if (req.session && req.session.userId) {
            const [profile, saved, app] = await Promise.all([
                StudentProfile.findOne({ userId: req.session.userId }).lean(),
                SavedOpportunity.findOne({ userId: req.session.userId, opportunityId: opportunity._id }).lean(),
                Application.findOne({ userId: req.session.userId, opportunityId: opportunity._id }).lean()
            ]);
            if (profile) match = calculateMatch(profile, opportunity);
            isSaved = Boolean(saved);
            application = app;
        }

        const related = await Opportunity.find({
            _id: { $ne: opportunity._id },
            verified: true,
            isExpired: false,
            type: opportunity.type
        }).limit(3).lean();

        res.render("opportunity-detail", {
            title: `${opportunity.title} — ScholarHub`,
            opportunity,
            match,
            isSaved,
            application,
            related
        });
    } catch (err) {
        return next(err);
    }
});

// ================= SCHOLARSHIP FINDER (fixed nested StudentProfile schema!) =================

router.get("/scholarships", requireLogin, async (req, res, next) => {
    try {
        const profile = await StudentProfile.findOne({ userId: req.session.userId }).lean();
        if (profile && req.query.edit !== "1") {
            return res.redirect("/scholarships/results");
        }
        return res.render("scholarships", {
            title: "Scholarship Finder — ScholarHub",
            profile
        });
    } catch (err) {
        return next(err);
    }
});

router.post("/scholarships/find", requireLogin, async (req, res, next) => {
    try {
        const {
            gender,
            state,
            district,
            educationLevel,
            institution,
            course,
            year,
            annualIncome,
            category,
            percentage,
            disability,
            firstGeneration,
            hosteller
        } = req.body;

        const existing = await StudentProfile.findOne({ userId: req.session.userId }).lean();
        const updates = {
            userId: req.session.userId,
            personal: {
                ...(existing?.personal || {}),
                gender: gender || existing?.personal?.gender || "",
                state: String(state || "").trim(),
                district: String(district || "").trim(),
                disability: disability === "on"
            },
            education: {
                ...(existing?.education || {}),
                level: educationLevel || existing?.education?.level || "",
                institution: String(institution || "").trim(),
                course: String(course || "").trim(),
                year: year ? Number(year) : undefined,
                percentage: percentage ? Number(percentage) : existing?.education?.percentage
            },
            financial: {
                ...(existing?.financial || {}),
                incomeAmount: annualIncome !== "" && annualIncome != null ? Number(annualIncome) : existing?.financial?.incomeAmount
            },
            eligibility: {
                ...(existing?.eligibility || {}),
                category: category || existing?.eligibility?.category || "",
                firstGenerationStudent: firstGeneration === "on",
                hosteller: hosteller === "on",
                girlStudent: gender === "Female" || Boolean(existing?.eligibility?.girlStudent)
            }
        };

        await StudentProfile.findOneAndUpdate(
            { userId: req.session.userId },
            updates,
            { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
        );

        setFlash(req, "success", "Scholarship profile updated! Showing your best matches.");
        return res.redirect("/scholarships/results");
    } catch (err) {
        return next(err);
    }
});

router.get("/scholarships/results", requireLogin, async (req, res, next) => {
    try {
        const profile = await StudentProfile.findOne({ userId: req.session.userId }).lean();
        if (!profile) {
            return res.redirect("/scholarships");
        }

        const opportunities = await Opportunity.find({
            type: "scholarship",
            verified: true,
            isExpired: false
        }).lean();

        const saved = await SavedOpportunity.find({ userId: req.session.userId }).select("opportunityId").lean();
        const savedIdSet = new Set(saved.map(s => s.opportunityId.toString()));

        const matched = opportunities
            .map(opp => ({
                opportunity: opp,
                match: calculateMatch(profile, opp),
                isSaved: savedIdSet.has(opp._id.toString())
            }))
            .sort((a, b) => b.match.score - a.match.score);

        res.render("scholarshipResults", {
            title: "Scholarship Matches — ScholarHub",
            profile,
            results: matched
        });
    } catch (err) {
        return next(err);
    }
});

module.exports = router;
