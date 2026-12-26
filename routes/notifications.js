const express = require("express");
const mongoose = require("mongoose");
const Notification = require("../models/notification");
const { requireLogin, setFlash } = require("../middleware/auth");

const router = express.Router();

router.get("/notifications", requireLogin, async (req, res, next) => {
    try {
        const notifications = await Notification.find({ userId: req.session.userId })
            .sort({ createdAt: -1 })
            .limit(60)
            .lean();

        res.render("notifications", {
            title: "Notifications — ScholarHub",
            notifications
        });
    } catch (err) {
        return next(err);
    }
});

router.post("/notifications/:id/read", requireLogin, async (req, res, next) => {
    try {
        if (mongoose.Types.ObjectId.isValid(req.params.id)) {
            await Notification.updateOne(
                { _id: req.params.id, userId: req.session.userId },
                { $set: { read: true } }
            );
        }
        return res.redirect(req.get("referer") || "/notifications");
    } catch (err) {
        return next(err);
    }
});

router.post("/notifications/read-all", requireLogin, async (req, res, next) => {
    try {
        await Notification.updateMany(
            { userId: req.session.userId, read: false },
            { $set: { read: true } }
        );
        setFlash(req, "success", "All notifications marked as read.");
        return res.redirect("/notifications");
    } catch (err) {
        return next(err);
    }
});

router.get("/api/notifications", requireLogin, async (req, res, next) => {
    try {
        const items = await Notification.find({ userId: req.session.userId })
            .sort({ createdAt: -1 })
            .limit(20)
            .lean();
        const unreadCount = items.filter(i => !i.read).length;
        res.json({ ok: true, unreadCount, notifications: items });
    } catch (err) {
        return next(err);
    }
});

module.exports = router;
