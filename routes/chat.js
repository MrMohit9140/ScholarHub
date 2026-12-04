const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const Report = require('../models/Report');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

function formatConversationForUser(conv, currentUserId) {
  const uid = String(currentUserId);
  const participants = (conv.participants || []).map((p) => ({
    _id: String(p._id),
    fullName: p.fullName,
    username: p.username,
    isOnline: p.privacySettings?.showOnlineStatus !== false ? Boolean(p.isOnline) : false,
    lastActiveAt: p.privacySettings?.showLastActive !== false ? p.lastActiveAt : null,
  }));

  const otherParticipant =
    conv.conversationType === 'private'
      ? participants.find((p) => p._id !== uid) || participants[0]
      : null;

  let unreadCount = 0;
  if (conv.unreadCounts) {
    if (typeof conv.unreadCounts.get === 'function') {
      unreadCount = Number(conv.unreadCounts.get(uid) || 0);
    } else {
      unreadCount = Number(conv.unreadCounts[uid] || 0);
    }
  }

  return {
    _id: String(conv._id),
    conversationType: conv.conversationType,
    displayName:
      conv.conversationType === 'group'
        ? conv.groupName || 'Study Group'
        : otherParticipant?.fullName || 'Student',
    otherParticipant,
    participants,
    groupName: conv.groupName || '',
    groupDescription: conv.groupDescription || '',
    groupAdmins: (conv.groupAdmins || []).map((id) => String(id)),
    lastMessage: conv.lastMessage || null,
    unreadCount,
    updatedAt: conv.updatedAt,
  };
}

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const uid = req.currentUser._id;

    // Optional ?user=username convenience to open/create private conversation
    if (req.query.user) {
      const targetUsername = String(req.query.user).toLowerCase().trim();
      const targetUser = await User.findOne({ username: targetUsername, status: 'active' }).lean();
      if (targetUser && String(targetUser._id) !== String(uid)) {
        const privateKey = Conversation.buildPrivateKey(uid, targetUser._id);
        let conv = await Conversation.findOne({ privateKey });
        if (!conv) {
          conv = await Conversation.create({
            participants: [uid, targetUser._id],
            conversationType: 'private',
            privateKey,
            createdBy: uid,
          });
        }
        return res.redirect(`/chat?c=${conv._id}`);
      }
    }

    const conversationsRaw = await Conversation.find({ participants: uid })
      .sort({ updatedAt: -1 })
      .populate('participants', 'fullName username isOnline lastActiveAt privacySettings')
      .lean();

    const conversations = conversationsRaw.map((c) => formatConversationForUser(c, uid));
    const activeConvId = req.query.c && mongoose.Types.ObjectId.isValid(req.query.c)
      ? req.query.c
      : conversations[0]?._id || null;

    let activeConversation = null;
    let initialMessages = [];

    if (activeConvId) {
      activeConversation = conversations.find((c) => c._id === activeConvId) || null;
      if (activeConversation) {
        const msgs = await Message.find({ conversationId: activeConvId })
          .sort({ createdAt: -1 })
          .limit(40)
          .populate('senderId', 'fullName username')
          .lean();
        initialMessages = msgs.reverse();
      }
    }

    res.render('chat/index', {
      title: 'Real-Time Chat — ScholarHub',
      conversations,
      activeConversation,
      initialMessages,
      blockedUserIds: (req.currentUser.blockedUsers || []).map((id) => String(id)),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/api/users/search', requireAuth, async (req, res, next) => {
  try {
    const q = (req.query.q || '').trim();
    if (!q) {
      const recentUsers = await User.find({
        _id: { $ne: req.currentUser._id },
        status: 'active',
      })
        .select('fullName username isOnline privacySettings')
        .sort({ lastActiveAt: -1 })
        .limit(12)
        .lean();
      return res.json({
        users: recentUsers.map((u) => ({
          _id: String(u._id),
          fullName: u.fullName,
          username: u.username,
          isOnline: u.privacySettings?.showOnlineStatus !== false ? Boolean(u.isOnline) : false,
        })),
      });
    }

    const safeRe = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const users = await User.find({
      _id: { $ne: req.currentUser._id },
      status: 'active',
      $or: [{ username: safeRe }, { fullName: safeRe }],
    })
      .select('fullName username isOnline privacySettings')
      .limit(15)
      .lean();

    res.json({
      users: users.map((u) => ({
        _id: String(u._id),
        fullName: u.fullName,
        username: u.username,
        isOnline: u.privacySettings?.showOnlineStatus !== false ? Boolean(u.isOnline) : false,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/api/conversations/:id/messages', requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid conversation ID.' });
    }

    const conv = await Conversation.findOne({
      _id: id,
      participants: req.currentUser._id,
    }).lean();

    if (!conv) {
      return res.status(403).json({ error: 'Access denied to conversation.' });
    }

    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 30));
    const query = { conversationId: conv._id };

    if (req.query.before) {
      const beforeDate = new Date(req.query.before);
      if (!Number.isNaN(beforeDate.getTime())) {
        query.createdAt = { $lt: beforeDate };
      }
    }

    const messages = await Message.find(query)
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('senderId', 'fullName username')
      .lean();

    res.json({
      messages: messages.reverse(),
      hasMore: messages.length === limit,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/private', requireAuth, async (req, res, next) => {
  try {
    const targetUserId = req.body.targetUserId;
    if (!mongoose.Types.ObjectId.isValid(targetUserId)) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }

    if (String(targetUserId) === String(req.currentUser._id)) {
      return res.status(400).json({ error: 'Cannot start a private chat with yourself.' });
    }

    const target = await User.findOne({ _id: targetUserId, status: 'active' }).lean();
    if (!target) {
      return res.status(404).json({ error: 'Target student not found.' });
    }

    const isBlockedByTarget = (target.blockedUsers || []).some(
      (id) => String(id) === String(req.currentUser._id)
    );
    if (isBlockedByTarget) {
      return res.status(403).json({ error: 'You cannot message this user.' });
    }

    const privateKey = Conversation.buildPrivateKey(req.currentUser._id, target._id);
    let conv = await Conversation.findOne({ privateKey });
    if (!conv) {
      conv = await Conversation.create({
        participants: [req.currentUser._id, target._id],
        conversationType: 'private',
        privateKey,
        createdBy: req.currentUser._id,
      });
    }

    if (req.xhr || req.headers.accept?.includes('application/json')) {
      const populated = await Conversation.findById(conv._id)
        .populate('participants', 'fullName username isOnline lastActiveAt privacySettings')
        .lean();
      return res.json({
        ok: true,
        conversation: formatConversationForUser(populated, req.currentUser._id),
      });
    }

    return res.redirect(`/chat?c=${conv._id}`);
  } catch (err) {
    next(err);
  }
});

router.post('/groups', requireAuth, async (req, res, next) => {
  try {
    const groupName = String(req.body.groupName || '').trim();
    const groupDescription = String(req.body.groupDescription || '').trim();
    if (groupName.length < 2 || groupName.length > 80) {
      return res.status(400).json({ error: 'Group name must be between 2 and 80 characters.' });
    }

    let rawMembers = req.body.memberIds || [];
    if (typeof rawMembers === 'string') {
      rawMembers = rawMembers.split(',').map((s) => s.trim()).filter(Boolean);
    }

    const validIds = [...new Set(rawMembers.filter((id) => mongoose.Types.ObjectId.isValid(id)))];
    const activeMembers = await User.find({
      _id: { $in: validIds },
      status: 'active',
    })
      .select('_id')
      .lean();

    const participantIds = [
      String(req.currentUser._id),
      ...activeMembers.map((u) => String(u._id)),
    ];
    const uniqueParticipants = [...new Set(participantIds)];

    const group = await Conversation.create({
      participants: uniqueParticipants,
      conversationType: 'group',
      groupName,
      groupDescription: groupDescription.slice(0, 300),
      groupAdmins: [req.currentUser._id],
      createdBy: req.currentUser._id,
      lastMessage: {
        text: `${req.currentUser.fullName} created the group "${groupName}"`,
        senderId: req.currentUser._id,
        createdAt: new Date(),
      },
    });

    await Message.create({
      conversationId: group._id,
      senderId: req.currentUser._id,
      messageText: `${req.currentUser.fullName} created the group "${groupName}".`,
      messageType: 'system',
    });

    const populated = await Conversation.findById(group._id)
      .populate('participants', 'fullName username isOnline lastActiveAt privacySettings')
      .lean();

    const formatted = formatConversationForUser(populated, req.currentUser._id);

    if (req.xhr || req.headers.accept?.includes('application/json')) {
      return res.status(201).json({ ok: true, conversation: formatted });
    }

    req.flash('success', `Group "${groupName}" created.`);
    return res.redirect(`/chat?c=${group._id}`);
  } catch (err) {
    next(err);
  }
});

router.post('/groups/:id/members', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid group ID.' });
    }

    const group = await Conversation.findOne({
      _id: req.params.id,
      conversationType: 'group',
      participants: req.currentUser._id,
    });

    if (!group) {
      return res.status(404).json({ error: 'Group not found.' });
    }

    const isAdmin = group.groupAdmins.some((id) => String(id) === String(req.currentUser._id));
    if (!isAdmin) {
      return res.status(403).json({ error: 'Only group administrators can add members.' });
    }

    const targetId = req.body.userId;
    if (!mongoose.Types.ObjectId.isValid(targetId)) {
      return res.status(400).json({ error: 'Invalid member ID.' });
    }

    const targetUser = await User.findOne({ _id: targetId, status: 'active' }).lean();
    if (!targetUser) {
      return res.status(404).json({ error: 'User not found.' });
    }

    if (!group.participants.some((id) => String(id) === String(targetUser._id))) {
      group.participants.push(targetUser._id);
      await group.save();
    }

    return res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/groups/:id/members/:userId', requireAuth, async (req, res, next) => {
  try {
    if (
      !mongoose.Types.ObjectId.isValid(req.params.id) ||
      !mongoose.Types.ObjectId.isValid(req.params.userId)
    ) {
      return res.status(400).json({ error: 'Invalid ID.' });
    }

    const group = await Conversation.findOne({
      _id: req.params.id,
      conversationType: 'group',
      participants: req.currentUser._id,
    });

    if (!group) {
      return res.status(404).json({ error: 'Group not found.' });
    }

    const isSelf = String(req.params.userId) === String(req.currentUser._id);
    const isAdmin = group.groupAdmins.some((id) => String(id) === String(req.currentUser._id));

    if (!isSelf && !isAdmin) {
      return res.status(403).json({ error: 'Only group admins can remove other members.' });
    }

    group.participants = group.participants.filter((id) => String(id) !== req.params.userId);
    group.groupAdmins = group.groupAdmins.filter((id) => String(id) !== req.params.userId);

    if (group.participants.length > 0 && group.groupAdmins.length === 0) {
      group.groupAdmins.push(group.participants[0]);
    }

    await group.save();
    return res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/groups/:id/admins', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid group ID.' });
    }

    const group = await Conversation.findOne({
      _id: req.params.id,
      conversationType: 'group',
      participants: req.currentUser._id,
    });

    if (!group) {
      return res.status(404).json({ error: 'Group not found.' });
    }

    const isAdmin = group.groupAdmins.some((id) => String(id) === String(req.currentUser._id));
    if (!isAdmin) {
      return res.status(403).json({ error: 'Only group admins can manage administrators.' });
    }

    const targetId = req.body.userId;
    if (!group.participants.some((id) => String(id) === String(targetId))) {
      return res.status(400).json({ error: 'User must be a member of the group.' });
    }

    if (!group.groupAdmins.some((id) => String(id) === String(targetId))) {
      group.groupAdmins.push(targetId);
      await group.save();
    }

    return res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/block/:userId', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.userId)) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    await User.findByIdAndUpdate(req.currentUser._id, {
      $addToSet: { blockedUsers: req.params.userId },
    });
    return res.json({ ok: true, blocked: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/block/:userId', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.userId)) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    await User.findByIdAndUpdate(req.currentUser._id, {
      $pull: { blockedUsers: req.params.userId },
    });
    return res.json({ ok: true, blocked: false });
  } catch (err) {
    next(err);
  }
});

router.post('/report', requireAuth, async (req, res, next) => {
  try {
    const { reportType, reportedUserId, reportedMessageId, reportedConversationId, reason } = req.body;
    if (!['user', 'message', 'group'].includes(reportType)) {
      return res.status(400).json({ error: 'Invalid report type.' });
    }
    if (!reason || String(reason).trim().length < 5) {
      return res.status(400).json({ error: 'Please provide a brief reason (at least 5 characters).' });
    }

    await Report.create({
      reporterId: req.currentUser._id,
      reportType,
      reportedUserId: mongoose.Types.ObjectId.isValid(reportedUserId) ? reportedUserId : null,
      reportedMessageId: mongoose.Types.ObjectId.isValid(reportedMessageId) ? reportedMessageId : null,
      reportedConversationId: mongoose.Types.ObjectId.isValid(reportedConversationId)
        ? reportedConversationId
        : null,
      reason: String(reason).trim().slice(0, 1000),
    });

    return res.status(201).json({ ok: true, message: 'Report submitted for administrator review.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
