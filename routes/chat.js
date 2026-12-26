const express = require("express");
const mongoose = require("mongoose");
const Conversation = require("../models/conversation");
const Message = require("../models/message");
const User = require("../models/users");
const Block = require("../models/block");
const { requireLogin, setFlash } = require("../middleware/auth");
const { apiLimiter } = require("../middleware/rateLimits");
const { getOnlineUserIds } = require("../services/socketService");
const { escapeRegex } = require("../services/profileService");

const router = express.Router();

router.get("/messages", requireLogin, async (req, res, next) => {
    try {
        const userId = req.session.userId.toString();
        const [conversationsRaw, students, blocks] = await Promise.all([
            Conversation.find({ participants: userId })
                .populate("participants", "name username field lastSeenAt")
                .sort({ lastMessageAt: -1 })
                .lean(),
            User.find({ _id: { $ne: userId }, isSuspended: false, showInCommunity: true })
                .select("name username field")
                .limit(50)
                .lean(),
            Block.find({ blockerId: userId }).select("blockedId").lean()
        ]);

        const onlineSet = new Set(getOnlineUserIds());
        const blockedSet = new Set(blocks.map(b => b.blockedId.toString()));

        const conversations = conversationsRaw.map(c => {
            const others = (c.participants || []).filter(p => p && p._id.toString() !== userId);
            const displayTitle = c.type === "group"
                ? (c.name || "Study Group")
                : (others[0] ? others[0].name : "Student");
            const otherOnline = c.type === "direct" && others[0] ? onlineSet.has(others[0]._id.toString()) : false;
            return {
                ...c,
                displayTitle,
                otherUser: others[0] || null,
                otherOnline,
                unreadCount: (c.unreadCounts && c.unreadCounts[userId]) || 0
            };
        });

        const activeId = req.query.c && mongoose.Types.ObjectId.isValid(req.query.c)
            ? req.query.c
            : (conversations[0] ? conversations[0]._id.toString() : "");

        res.render("messages", {
            title: "Messages — ScholarHub",
            conversations,
            students,
            activeConversationId: activeId,
            blockedIds: Array.from(blockedSet)
        });
    } catch (err) {
        return next(err);
    }
});

// Start or fetch direct conversation
router.post("/messages/direct/:targetUserId", requireLogin, async (req, res, next) => {
    try {
        const userId = req.session.userId.toString();
        const targetId = req.params.targetUserId;
        if (!mongoose.Types.ObjectId.isValid(targetId) || targetId === userId) {
            setFlash(req, "error", "Cannot start a conversation with this user.");
            return res.redirect("/messages");
        }

        const target = await User.findOne({ _id: targetId, isSuspended: false }).select("_id").lean();
        if (!target) {
            setFlash(req, "error", "User not found.");
            return res.redirect("/messages");
        }

        const directKey = [userId, targetId].sort().join(":");
        let conv = await Conversation.findOne({ directKey });
        if (!conv) {
            conv = await Conversation.create({
                type: "direct",
                participants: [userId, targetId],
                createdBy: userId,
                directKey,
                unreadCounts: { [userId]: 0, [targetId]: 0 }
            });
        }
        return res.redirect(`/messages?c=${conv._id}`);
    } catch (err) {
        return next(err);
    }
});

// Create group conversation
router.post("/messages/group", requireLogin, async (req, res, next) => {
    try {
        const userId = req.session.userId.toString();
        const name = String(req.body.name || "").trim().slice(0, 100);
        const description = String(req.body.description || "").trim().slice(0, 300);
        const memberIdsRaw = Array.isArray(req.body.members)
            ? req.body.members
            : req.body.members
                ? [req.body.members]
                : [];

        const memberIds = [...new Set([
            userId,
            ...memberIdsRaw.filter(id => mongoose.Types.ObjectId.isValid(id))
        ])];

        if (!name || memberIds.length < 2) {
            setFlash(req, "error", "Provide a group name and select at least one member.");
            return res.redirect("/messages");
        }

        const unreadCounts = {};
        for (const id of memberIds) unreadCounts[id] = 0;

        const conv = await Conversation.create({
            type: "group",
            name,
            description,
            participants: memberIds,
            admins: [userId],
            createdBy: userId,
            unreadCounts
        });

        setFlash(req, "success", `Group "${name}" created.`);
        return res.redirect(`/messages?c=${conv._id}`);
    } catch (err) {
        return next(err);
    }
});

// API: Fetch paginated messages (strict membership check)
router.get("/api/conversations/:id/messages", requireLogin, apiLimiter, async (req, res, next) => {
    try {
        const userId = req.session.userId.toString();
        const convId = req.params.id;
        if (!mongoose.Types.ObjectId.isValid(convId)) {
            return res.status(400).json({ error: "Invalid conversation ID." });
        }

        const conv = await Conversation.findOne({ _id: convId, participants: userId })
            .populate("participants", "name username field lastSeenAt")
            .lean();
        if (!conv) {
            return res.status(403).json({ error: "Access denied. You are not a member of this conversation." });
        }

        const limit = Math.min(50, Math.max(10, parseInt(req.query.limit, 10) || 30));
        const query = { conversationId: convId, isDeleted: false };
        if (req.query.before) {
            const beforeDate = new Date(req.query.before);
            if (!Number.isNaN(beforeDate.getTime())) {
                query.createdAt = { $lt: beforeDate };
            }
        }

        const msgs = await Message.find(query)
            .sort({ createdAt: -1 })
            .limit(limit + 1)
            .populate("senderId", "name username")
            .lean();

        const hasMore = msgs.length > limit;
        const page = msgs.slice(0, limit).reverse().map(m => ({
            _id: m._id.toString(),
            conversationId: m.conversationId.toString(),
            senderId: m.senderId ? m.senderId._id.toString() : "",
            senderName: m.senderId ? m.senderId.name : "Deleted User",
            senderUsername: m.senderId ? m.senderId.username : "",
            body: m.body,
            readBy: (m.readBy || []).map(id => id.toString()),
            createdAt: m.createdAt
        }));

        // Clear unread count for current user
        await Conversation.updateOne(
            { _id: convId },
            { $set: { [`unreadCounts.${userId}`]: 0 } }
        );
        await Message.updateMany(
            { conversationId: convId, readBy: { $ne: userId } },
            { $addToSet: { readBy: userId } }
        );

        const onlineSet = new Set(getOnlineUserIds());
        return res.json({
            ok: true,
            conversation: {
                _id: conv._id.toString(),
                type: conv.type,
                name: conv.name,
                participants: conv.participants.map(p => ({
                    _id: p._id.toString(),
                    name: p.name,
                    username: p.username,
                    online: onlineSet.has(p._id.toString())
                }))
            },
            messages: page,
            hasMore
        });
    } catch (err) {
        return next(err);
    }
});

// API: REST fallback to send a message (strict membership check)
router.post("/api/conversations/:id/messages", requireLogin, apiLimiter, async (req, res, next) => {
    try {
        const userId = req.session.userId.toString();
        const convId = req.params.id;
        const body = typeof req.body.body === "string" ? req.body.body.trim() : "";

        if (!mongoose.Types.ObjectId.isValid(convId) || !body || body.length > 4000) {
            return res.status(400).json({ error: "Valid conversation and message (1–4000 chars) required." });
        }

        const conv = await Conversation.findOne({ _id: convId, participants: userId });
        if (!conv) {
            return res.status(403).json({ error: "Not a member of this conversation." });
        }

        if (conv.type === "direct") {
            const otherId = conv.participants.find(p => p.toString() !== userId);
            if (otherId) {
                const blocked = await Block.findOne({
                    $or: [
                        { blockerId: userId, blockedId: otherId },
                        { blockerId: otherId, blockedId: userId }
                    ]
                }).lean();
                if (blocked) {
                    return res.status(403).json({ error: "Messaging is blocked between these users." });
                }
            }
        }

        const message = await Message.create({
            conversationId: conv._id,
            senderId: userId,
            body,
            readBy: [userId]
        });

        const unreadCounts = { ...(conv.unreadCounts || {}) };
        for (const p of conv.participants) {
            const pid = p.toString();
            unreadCounts[pid] = pid === userId ? 0 : (unreadCounts[pid] || 0) + 1;
        }
        conv.lastMessageText = body.slice(0, 140);
        conv.lastMessageSenderId = userId;
        conv.lastMessageAt = message.createdAt;
        conv.unreadCounts = unreadCounts;
        conv.markModified("unreadCounts");
        await conv.save();

        return res.status(201).json({
            ok: true,
            message: {
                _id: message._id.toString(),
                conversationId: conv._id.toString(),
                senderId: userId,
                senderName: req.session.name,
                senderUsername: req.session.username,
                body: message.body,
                readBy: [userId],
                createdAt: message.createdAt
            }
        });
    } catch (err) {
        return next(err);
    }
});

// Block / unblock user
router.post("/messages/block/:targetUserId", requireLogin, async (req, res, next) => {
    try {
        const userId = req.session.userId.toString();
        const targetId = req.params.targetUserId;
        if (!mongoose.Types.ObjectId.isValid(targetId) || targetId === userId) {
            return res.redirect("/messages");
        }
        const existing = await Block.findOne({ blockerId: userId, blockedId: targetId });
        if (existing) {
            await Block.deleteOne({ _id: existing._id });
            setFlash(req, "success", "User unblocked.");
        } else {
            await Block.create({ blockerId: userId, blockedId: targetId });
            setFlash(req, "success", "User blocked from messaging you.");
        }
        return res.redirect("/messages");
    } catch (err) {
        return next(err);
    }
});

// Search users for chat
router.get("/api/users/search", requireLogin, apiLimiter, async (req, res, next) => {
    try {
        const q = String(req.query.q || "").trim();
        if (q.length < 1) return res.json({ users: [] });
        const rx = new RegExp(escapeRegex(q), "i");
        const users = await User.find({
            _id: { $ne: req.session.userId },
            isSuspended: false,
            showInCommunity: true,
            $or: [{ name: rx }, { username: rx }]
        })
            .select("name username field")
            .limit(12)
            .lean();
        return res.json({ users });
    } catch (err) {
        return next(err);
    }
});

module.exports = router;
