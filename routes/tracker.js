const express = require("express");
const mongoose = require("mongoose");
const SavedOpportunity = require("../models/savedOpportunity");
const Application = require("../models/application");
const Opportunity = require("../models/opportunity");
const { APPLICATION_STATUSES } = require("../models/application");
const { requireLogin, setFlash } = require("../middleware/auth");
const { apiLimiter } = require("../middleware/rateLimits");
const { createNotification } = require("../services/notificationService");

const router = express.Router();

// ================= SAVED OPPORTUNITIES =================

router.get("/saved", requireLogin, async (req, res, next) => {
    try {
        const [saved, apps] = await Promise.all([
            SavedOpportunity.find({ userId: req.session.userId })
                .populate("opportunityId")
                .sort({ createdAt: -1 })
                .lean(),
            Application.find({ userId: req.session.userId, opportunityId: { $ne: null } })
                .select("opportunityId status")
                .lean()
        ]);

        const statusMap = {};
        for (const a of apps) {
            statusMap[a.opportunityId.toString()] = a.status;
        }

        res.render("saved", {
            title: "Saved Opportunities — ScholarHub",
            savedItems: saved.filter(s => s.opportunityId),
            statusMap
        });
    } catch (err) {
        return next(err);
    }
});

router.post("/api/saved/:opportunityId", requireLogin, apiLimiter, async (req, res, next) => {
    try {
        const { opportunityId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(opportunityId)) {
            return res.status(400).json({ error: "Invalid opportunity ID." });
        }

        const opp = await Opportunity.findById(opportunityId).select("_id title").lean();
        if (!opp) {
            return res.status(404).json({ error: "Opportunity not found." });
        }

        const existing = await SavedOpportunity.findOne({ userId: req.session.userId, opportunityId });
        if (existing) {
            await SavedOpportunity.deleteOne({ _id: existing._id });
            return res.json({ ok: true, saved: false, message: "Removed from saved." });
        }

        await SavedOpportunity.create({ userId: req.session.userId, opportunityId });
        return res.json({ ok: true, saved: true, message: "Opportunity saved." });
    } catch (err) {
        return next(err);
    }
});

router.post("/saved/:opportunityId/remove", requireLogin, async (req, res, next) => {
    try {
        if (mongoose.Types.ObjectId.isValid(req.params.opportunityId)) {
            await SavedOpportunity.deleteOne({
                userId: req.session.userId,
                opportunityId: req.params.opportunityId
            });
            setFlash(req, "success", "Removed from saved opportunities.");
        }
        return res.redirect("/saved");
    } catch (err) {
        return next(err);
    }
});

// ================= APPLICATION TRACKER =================

router.get("/applications", requireLogin, async (req, res, next) => {
    try {
        const statusFilter = APPLICATION_STATUSES.includes(req.query.status) ? req.query.status : "";
        const query = { userId: req.session.userId, opportunityId: { $ne: null } };
        if (statusFilter) query.status = statusFilter;

        const [applications, allApps] = await Promise.all([
            Application.find(query)
                .populate("opportunityId")
                .sort({ updatedAt: -1 })
                .lean(),
            Application.find({ userId: req.session.userId, opportunityId: { $ne: null } })
                .select("status")
                .lean()
        ]);

        const counts = { all: allApps.length };
        for (const s of APPLICATION_STATUSES) counts[s] = 0;
        for (const a of allApps) {
            counts[a.status] = (counts[a.status] || 0) + 1;
        }

        res.render("applications", {
            title: "My Applications — ScholarHub",
            applications: applications.filter(a => a.opportunityId),
            statuses: APPLICATION_STATUSES,
            statusFilter,
            counts
        });
    } catch (err) {
        return next(err);
    }
});

router.post("/applications", requireLogin, async (req, res, next) => {
    try {
        const { opportunityId, status, notes, appliedAt, redirectTo } = req.body;
        if (!mongoose.Types.ObjectId.isValid(opportunityId)) {
            setFlash(req, "error", "Invalid opportunity.");
            return res.redirect("/applications");
        }

        const opp = await Opportunity.findById(opportunityId).lean();
        if (!opp) {
            setFlash(req, "error", "Opportunity not found.");
            return res.redirect("/opportunities");
        }

        const cleanStatus = APPLICATION_STATUSES.includes(status) ? status : "Interested";
        const cleanNotes = String(notes || "").trim().slice(0, 2000);
        const appliedDate = appliedAt ? new Date(appliedAt) : (cleanStatus === "Applied" ? new Date() : null);

        const existing = await Application.findOne({ userId: req.session.userId, opportunityId });
        if (existing) {
            const changed = existing.status !== cleanStatus;
            existing.status = cleanStatus;
            existing.notes = cleanNotes;
            if (appliedDate && !Number.isNaN(appliedDate.getTime())) {
                existing.appliedAt = appliedDate;
            }
            if (changed) {
                existing.history.push({ status: cleanStatus, note: cleanNotes.slice(0, 140) });
                await createNotification({
                    userId: req.session.userId,
                    type: "application_update",
                    title: `Application updated: ${opp.title}`,
                    body: `Status changed to ${cleanStatus}.`,
                    link: "/applications"
                });
            }
            await existing.save();
            setFlash(req, "success", `Application updated to "${cleanStatus}".`);
        } else {
            await Application.create({
                userId: req.session.userId,
                opportunityId,
                status: cleanStatus,
                notes: cleanNotes,
                appliedAt: appliedDate && !Number.isNaN(appliedDate.getTime()) ? appliedDate : null,
                deadlineSnapshot: opp.deadline || null,
                history: [{ status: cleanStatus, note: cleanNotes.slice(0, 140) }]
            });
            setFlash(req, "success", `Added "${opp.title}" to your application tracker.`);
        }

        const safeRedirect = redirectTo && redirectTo.startsWith("/") && !redirectTo.startsWith("//")
            ? redirectTo
            : "/applications";
        return res.redirect(safeRedirect);
    } catch (err) {
        return next(err);
    }
});

router.post("/applications/:id/update", requireLogin, async (req, res, next) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.redirect("/applications");
        }
        const app = await Application.findOne({ _id: req.params.id, userId: req.session.userId }).populate("opportunityId", "title");
        if (!app) {
            setFlash(req, "error", "Application record not found.");
            return res.redirect("/applications");
        }

        const cleanStatus = APPLICATION_STATUSES.includes(req.body.status) ? req.body.status : app.status;
        const cleanNotes = String(req.body.notes ?? app.notes).trim().slice(0, 2000);
        const statusChanged = app.status !== cleanStatus;

        app.status = cleanStatus;
        app.notes = cleanNotes;
        if (req.body.appliedAt) {
            const d = new Date(req.body.appliedAt);
            if (!Number.isNaN(d.getTime())) app.appliedAt = d;
        } else if (cleanStatus === "Applied" && !app.appliedAt) {
            app.appliedAt = new Date();
        }
        if (statusChanged) {
            app.history.push({ status: cleanStatus, note: cleanNotes.slice(0, 140) });
        }
        await app.save();

        setFlash(req, "success", "Application progress saved.");
        return res.redirect("/applications");
    } catch (err) {
        return next(err);
    }
});

router.post("/applications/:id/delete", requireLogin, async (req, res, next) => {
    try {
        if (mongoose.Types.ObjectId.isValid(req.params.id)) {
            await Application.deleteOne({ _id: req.params.id, userId: req.session.userId });
            setFlash(req, "success", "Application removed.");
        }
        return res.redirect("/applications");
    } catch (err) {
        return next(err);
    }
});

module.exports = router;
