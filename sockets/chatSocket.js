const mongoose = require('mongoose');
const User = require('../models/User');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const { createNotification } = require('../services/notificationService');
const { registerPresenceHandlers } = require('./presenceSocket');

const MESSAGE_RATE_WINDOW_MS = 10000;
const MESSAGE_RATE_MAX = 20;

function isValidObjectId(id) {
  return typeof id === 'string' && mongoose.Types.ObjectId.isValid(id);
}

function attachSocketServer(io, sessionMiddleware) {
  // Share express-session with Socket.IO handshake
  io.engine.use(sessionMiddleware);

  io.use(async (socket, next) => {
    try {
      const session = socket.request.session;
      if (!session || !session.userId) {
        return next(new Error('Unauthorized: Authentication required.'));
      }

      const user = await User.findById(session.userId).select('-passwordHash').lean();
      if (!user || user.status === 'suspended') {
        return next(new Error('Unauthorized: Account unavailable.'));
      }

      socket.user = user;
      return next();
    } catch (err) {
      return next(err);
    }
  });

  io.on('connection', async (socket) => {
    const user = socket.user;
    const uid = String(user._id);

    socket.join(`user:${uid}`);
    registerPresenceHandlers(io, socket);

    // Join all existing conversation rooms for this authenticated user
    try {
      const conversations = await Conversation.find({ participants: user._id })
        .select('_id')
        .lean();
      for (const conv of conversations) {
        socket.join(`conv:${conv._id}`);
      }
    } catch (err) {
      console.error('[ChatSocket] room auto-join error:', err.message);
    }

    const rateTimestamps = [];

    socket.on('chat:join', async (payload, ack) => {
      try {
        const conversationId = payload && payload.conversationId;
        if (!isValidObjectId(conversationId)) {
          if (ack) ack({ ok: false, error: 'Invalid conversation ID.' });
          return;
        }

        const conv = await Conversation.findOne({
          _id: conversationId,
          participants: user._id,
        })
          .select('_id')
          .lean();

        if (!conv) {
          if (ack) ack({ ok: false, error: 'Access denied to conversation.' });
          return;
        }

        socket.join(`conv:${conversationId}`);
        if (ack) ack({ ok: true });
      } catch (err) {
        if (ack) ack({ ok: false, error: 'Failed to join conversation.' });
      }
    });

    socket.on('chat:typing', async (payload) => {
      const conversationId = payload && payload.conversationId;
      const isTyping = Boolean(payload && payload.isTyping);
      if (!isValidObjectId(conversationId)) return;

      const conv = await Conversation.findOne({
        _id: conversationId,
        participants: user._id,
      })
        .select('_id')
        .lean();

      if (!conv) return;

      socket.to(`conv:${conversationId}`).emit('chat:typing', {
        conversationId,
        userId: uid,
        username: user.username,
        fullName: user.fullName,
        isTyping,
      });
    });

    socket.on('chat:message', async (payload, ack) => {
      try {
        const nowMs = Date.now();
        while (rateTimestamps.length && nowMs - rateTimestamps[0] > MESSAGE_RATE_WINDOW_MS) {
          rateTimestamps.shift();
        }
        if (rateTimestamps.length >= MESSAGE_RATE_MAX) {
          if (ack) ack({ ok: false, error: 'Too many messages sent. Please slow down.' });
          return;
        }
        rateTimestamps.push(nowMs);

        const conversationId = payload && payload.conversationId;
        const rawText = payload && typeof payload.messageText === 'string' ? payload.messageText : '';
        const messageText = rawText.trim();

        if (!isValidObjectId(conversationId)) {
          if (ack) ack({ ok: false, error: 'Invalid conversation ID.' });
          return;
        }

        if (!messageText || messageText.length > 2000) {
          if (ack) ack({ ok: false, error: 'Message must be between 1 and 2000 characters.' });
          return;
        }

        const conv = await Conversation.findOne({
          _id: conversationId,
          participants: user._id,
        });

        if (!conv) {
          if (ack) ack({ ok: false, error: 'Conversation not found or access denied.' });
          return;
        }

        // Enforce blocking rules on private conversations
        if (conv.conversationType === 'private') {
          const otherId = conv.participants.find((p) => String(p) !== uid);
          if (otherId) {
            const [senderDoc, recipientDoc] = await Promise.all([
              User.findById(user._id).select('blockedUsers').lean(),
              User.findById(otherId).select('blockedUsers status').lean(),
            ]);

            if (!recipientDoc || recipientDoc.status === 'suspended') {
              if (ack) ack({ ok: false, error: 'Recipient account is unavailable.' });
              return;
            }

            const senderBlocked = (senderDoc?.blockedUsers || []).some(
              (id) => String(id) === String(otherId)
            );
            const recipientBlocked = (recipientDoc?.blockedUsers || []).some(
              (id) => String(id) === uid
            );

            if (senderBlocked || recipientBlocked) {
              if (ack) ack({ ok: false, error: 'Messaging is blocked between these users.' });
              return;
            }
          }
        }

        const msg = await Message.create({
          conversationId: conv._id,
          senderId: user._id,
          messageText,
          messageType: 'text',
          readBy: [{ userId: user._id, readAt: new Date() }],
        });

        conv.lastMessage = {
          text: messageText.slice(0, 140),
          senderId: user._id,
          createdAt: msg.createdAt,
        };

        for (const participantId of conv.participants) {
          const pid = String(participantId);
          if (pid !== uid) {
            const prev = Number(conv.unreadCounts.get(pid) || 0);
            conv.unreadCounts.set(pid, prev + 1);
          }
        }
        await conv.save();

        const serializedMessage = {
          _id: String(msg._id),
          conversationId: String(conv._id),
          senderId: {
            _id: uid,
            fullName: user.fullName,
            username: user.username,
          },
          messageText: msg.messageText,
          messageType: msg.messageType,
          readBy: msg.readBy,
          createdAt: msg.createdAt,
        };

        socket.join(`conv:${conv._id}`);
        io.to(`conv:${conv._id}`).emit('chat:message', serializedMessage);

        for (const participantId of conv.participants) {
          const pid = String(participantId);
          io.to(`user:${pid}`).emit('chat:conversation_updated', {
            conversationId: String(conv._id),
            lastMessage: conv.lastMessage,
            unreadCount: Number(conv.unreadCounts.get(pid) || 0),
          });
        }

        // Send notifications to other participants
        for (const participantId of conv.participants) {
          const pid = String(participantId);
          if (pid === uid) continue;
          const isGroup = conv.conversationType === 'group';
          createNotification({
            userId: participantId,
            type: isGroup ? 'group_chat_message' : 'new_private_message',
            title: isGroup
              ? `New message in ${conv.groupName || 'Group Chat'}`
              : `New message from ${user.fullName}`,
            message: messageText.slice(0, 120),
            link: `/chat?c=${conv._id}`,
            relatedConversationId: conv._id,
          }).catch(() => {});
        }

        if (ack) ack({ ok: true, message: serializedMessage });
      } catch (err) {
        console.error('[ChatSocket] chat:message error:', err.message);
        if (ack) ack({ ok: false, error: 'Failed to send message.' });
      }
    });

    socket.on('chat:read', async (payload, ack) => {
      try {
        const conversationId = payload && payload.conversationId;
        if (!isValidObjectId(conversationId)) {
          if (ack) ack({ ok: false });
          return;
        }

        const conv = await Conversation.findOne({
          _id: conversationId,
          participants: user._id,
        });
        if (!conv) {
          if (ack) ack({ ok: false });
          return;
        }

        const now = new Date();
        await Message.updateMany(
          {
            conversationId: conv._id,
            senderId: { $ne: user._id },
            'readBy.userId': { $ne: user._id },
          },
          {
            $push: { readBy: { userId: user._id, readAt: now } },
          }
        );

        conv.unreadCounts.set(uid, 0);
        await conv.save();

        io.to(`conv:${conv._id}`).emit('chat:read_receipt', {
          conversationId: String(conv._id),
          userId: uid,
          readAt: now,
        });

        io.to(`user:${uid}`).emit('chat:conversation_updated', {
          conversationId: String(conv._id),
          unreadCount: 0,
        });

        if (ack) ack({ ok: true });
      } catch (err) {
        if (ack) ack({ ok: false });
      }
    });
  });
}

module.exports = {
  attachSocketServer,
};
