const { Server } = require("socket.io");
const mongoose = require("mongoose");
const Conversation = require("../models/conversation");
const Message = require("../models/message");
const User = require("../models/users");
const Block = require("../models/block");
const { createNotification } = require("./notificationService");
const { env } = require("../config/env");
const logger = require("../config/logger");

// In-memory online user socket tracker (works for single instance; Redis adapter documented for multi-instance scaling)
const onlineUsers = new Map(); // userId -> Set(socketId)

function getOnlineUserIds() {
    return Array.from(onlineUsers.keys());
}

function isUserOnline(userId) {
    return onlineUsers.has(String(userId));
}

function initSocketIO(httpServer, sessionMiddleware) {
    const io = new Server(httpServer, {
        cors: env.IS_PROD
            ? { origin: env.APP_URL, credentials: true }
            : { origin: true, credentials: true }
    });

    // Share Express session with Socket.IO handshake
    io.use((socket, next) => {
        sessionMiddleware(socket.request, {}, err => {
            if (err) return next(err);
            const sess = socket.request.session;
            if (!sess || !sess.userId) {
                return next(new Error("Authentication required"));
            }
            socket.userId = String(sess.userId);
            socket.username = sess.username || "";
            socket.userName = sess.name || "";
            return next();
        });
    });

    io.on("connection", async socket => {
        const userId = socket.userId;

        if (!onlineUsers.has(userId)) {
            onlineUsers.set(userId, new Set());
        }
        onlineUsers.get(userId).add(socket.id);
        socket.join(`user:${userId}`);

        // Broadcast presence update
        io.emit("presence:update", { userId, online: true });

        // Join user's existing conversations automatically
        try {
            const convos = await Conversation.find({ participants: userId }).select("_id").lean();
            for (const c of convos) {
                socket.join(`conv:${c._id}`);
            }
        } catch (err) {
            logger.warn("Socket conversation join failed", { error: err.message });
        }

        socket.on("conversation:join", async conversationId => {
            if (!mongoose.Types.ObjectId.isValid(conversationId)) return;
            const conv = await Conversation.findOne({ _id: conversationId, participants: userId }).select("_id").lean();
            if (!conv) {
                socket.emit("chat:error", { message: "Unauthorized conversation access." });
                return;
            }
            socket.join(`conv:${conversationId}`);
        });

        socket.on("typing:start", async ({ conversationId } = {}) => {
            if (!mongoose.Types.ObjectId.isValid(conversationId)) return;
            const conv = await Conversation.findOne({ _id: conversationId, participants: userId }).select("_id").lean();
            if (!conv) return;
            socket.to(`conv:${conversationId}`).emit("typing:update", {
                conversationId,
                userId,
                name: socket.userName,
                typing: true
            });
        });

        socket.on("typing:stop", async ({ conversationId } = {}) => {
            if (!mongoose.Types.ObjectId.isValid(conversationId)) return;
            socket.to(`conv:${conversationId}`).emit("typing:update", {
                conversationId,
                userId,
                name: socket.userName,
                typing: false
            });
        });

        socket.on("message:send", async (payload, ack) => {
            try {
                const { conversationId, body } = payload || {};
                const text = typeof body === "string" ? body.trim() : "";
                if (!mongoose.Types.ObjectId.isValid(conversationId) || !text) {
                    if (typeof ack === "function") ack({ ok: false, error: "Message cannot be empty." });
                    return;
                }
                if (text.length > 4000) {
                    if (typeof ack === "function") ack({ ok: false, error: "Message exceeds 4,000 characters." });
                    return;
                }

                // Server-side membership verification
                const conv = await Conversation.findOne({ _id: conversationId, participants: userId });
                if (!conv) {
                    if (typeof ack === "function") ack({ ok: false, error: "You are not a member of this conversation." });
                    return;
                }

                // Direct chat block check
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
                            if (typeof ack === "function") ack({ ok: false, error: "Messaging is blocked between these users." });
                            return;
                        }
                    }
                }

                const message = await Message.create({
                    conversationId: conv._id,
                    senderId: userId,
                    body: text,
                    readBy: [userId]
                });

                const unreadCounts = { ...(conv.unreadCounts || {}) };
                for (const p of conv.participants) {
                    const pid = p.toString();
                    if (pid !== userId) {
                        unreadCounts[pid] = (unreadCounts[pid] || 0) + 1;
                    }
                }
                unreadCounts[userId] = 0;

                conv.lastMessageText = text.slice(0, 140);
                conv.lastMessageSenderId = userId;
                conv.lastMessageAt = message.createdAt;
                conv.unreadCounts = unreadCounts;
                conv.markModified("unreadCounts");
                await conv.save();

                const outgoing = {
                    _id: message._id.toString(),
                    conversationId: conv._id.toString(),
                    senderId: userId,
                    senderName: socket.userName,
                    senderUsername: socket.username,
                    body: message.body,
                    readBy: [userId],
                    createdAt: message.createdAt
                };

                // Emit to conversation room AND each participant's personal room for sidebar updates
                io.to(`conv:${conv._id}`).emit("message:new", outgoing);
                for (const p of conv.participants) {
                    const pid = p.toString();
                    io.to(`user:${pid}`).emit("conversation:updated", {
                        conversationId: conv._id.toString(),
                        lastMessageText: conv.lastMessageText,
                        lastMessageAt: conv.lastMessageAt,
                        unreadCount: unreadCounts[pid] || 0
                    });
                    if (pid !== userId && !isUserOnline(pid)) {
                        createNotification({
                            userId: pid,
                            type: "message",
                            title: `New message from ${socket.userName}`,
                            body: text.slice(0, 120),
                            link: `/messages?c=${conv._id}`,
                            dedupKey: `msg:${conv._id}:${new Date().toISOString().slice(0, 13)}`
                        });
                    }
                }

                if (typeof ack === "function") ack({ ok: true, message: outgoing });
            } catch (err) {
                logger.error("Socket message:send error", { error: err.message });
                if (typeof ack === "function") ack({ ok: false, error: "Unable to send message." });
            }
        });

        socket.on("messages:read", async ({ conversationId } = {}) => {
            try {
                if (!mongoose.Types.ObjectId.isValid(conversationId)) return;
                const conv = await Conversation.findOne({ _id: conversationId, participants: userId });
                if (!conv) return;

                await Message.updateMany(
                    { conversationId, readBy: { $ne: userId } },
                    { $addToSet: { readBy: userId } }
                );

                const unreadCounts = { ...(conv.unreadCounts || {}) };
                unreadCounts[userId] = 0;
                conv.unreadCounts = unreadCounts;
                conv.markModified("unreadCounts");
                await conv.save();

                socket.to(`conv:${conversationId}`).emit("messages:read", {
                    conversationId,
                    userId
                });
            } catch (err) {
                logger.warn("Socket messages:read error", { error: err.message });
            }
        });

        socket.on("disconnect", async () => {
            const set = onlineUsers.get(userId);
            if (set) {
                set.delete(socket.id);
                if (set.size === 0) {
                    onlineUsers.delete(userId);
                    io.emit("presence:update", { userId, online: false });
                    try {
                        await User.findByIdAndUpdate(userId, { lastSeenAt: new Date() });
                    } catch (_) {
                        // non-fatal
                    }
                }
            }
        });
    });

    return io;
}

module.exports = { initSocketIO, getOnlineUserIds, isUserOnline };
