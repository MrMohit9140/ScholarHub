const Notification = require("../models/notification");
const User = require("../models/users");
const Application = require("../models/application");
const SavedOpportunity = require("../models/savedOpportunity");
const Opportunity = require("../models/opportunity");
const logger = require("../config/logger");

const PREF_MAP = {
    opportunity_match: "matchedOpportunities",
    deadline_reminder: "deadlines",
    saved_update: "savedUpdates",
    application_update: "applications",
    message: "messages",
    community: "community"
};

async function createNotification({ userId, type = "system", title, body = "", link = "/dashboard", dedupKey = null }) {
    try {
        if (!userId || !title) return null;

        const prefKey = PREF_MAP[type];
        if (prefKey) {
            const user = await User.findById(userId).select("notificationPreferences").lean();
            if (user && user.notificationPreferences && user.notificationPreferences[prefKey] === false) {
                return null;
            }
        }

        if (dedupKey) {
            const existing = await Notification.findOne({ userId, dedupKey }).lean();
            if (existing) return existing;
        }

        return await Notification.create({
            userId,
            type,
            title: String(title).slice(0, 140),
            body: String(body).slice(0, 400),
            link,
            dedupKey
        });
    } catch (err) {
        logger.warn("Failed to create notification", { error: err.message, type });
        return null;
    }
}

async function runDeadlineReminders() {
    const now = new Date();
    const soon = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    let created = 0;

    try {
        const upcomingOpps = await Opportunity.find({
            verified: true,
            isExpired: false,
            deadline: { $gte: now, $lte: soon }
        }).select("_id title deadline").lean();

        for (const opp of upcomingOpps) {
            const [saved, apps] = await Promise.all([
                SavedOpportunity.find({ opportunityId: opp._id }).select("userId").lean(),
                Application.find({
                    opportunityId: opp._id,
                    status: { $in: ["Interested", "Planning"] }
                }).select("userId").lean()
            ]);

            const userIds = new Set([
                ...saved.map(s => s.userId.toString()),
                ...apps.map(a => a.userId.toString())
            ]);

            const daysLeft = Math.max(1, Math.ceil((new Date(opp.deadline) - now) / (1000 * 60 * 60 * 24)));
            const dateKey = new Date(opp.deadline).toISOString().slice(0, 10);

            for (const uid of userIds) {
                const n = await createNotification({
                    userId: uid,
                    type: "deadline_reminder",
                    title: `Deadline in ${daysLeft} day${daysLeft === 1 ? "" : "s"}: ${opp.title}`,
                    body: `Your saved/tracked opportunity closes on ${new Date(opp.deadline).toLocaleDateString("en-IN")}.`,
                    link: `/opportunities/${opp._id}`,
                    dedupKey: `deadline:${opp._id}:${dateKey}:${daysLeft <= 2 ? "urgent" : "week"}`
                });
                if (n) created++;
            }
        }
    } catch (err) {
        logger.error("Deadline reminder job failed", { error: err.message });
    }

    return { created };
}

module.exports = { createNotification, runDeadlineReminders };
