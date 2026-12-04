const express = require('express');
const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const User = require('../models/User');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const filter = req.query.filter === 'unread' ? { isRead: false } : {};
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = 20;
    const skip = (page - 1) * limit;

    const query = { userId: req.currentUser._id, ...filter };

    const [totalCount, notifications] = await Promise.all([
      Notification.countDocuments(query),
      Notification.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    res.render('notifications/index', {
      title: 'Notifications — ScholarHub',
      notifications,
      filter: req.query.filter || 'all',
      preferences: req.currentUser.notificationPreferences || {},
      pagination: {
        page,
        totalPages: Math.max(1, Math.ceil(totalCount / limit)),
        totalCount,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/read-all', requireAuth, async (req, res, next) => {
  try {
    await Notification.updateMany(
      { userId: req.currentUser._id, isRead: false },
      { $set: { isRead: true, readAt: new Date() } }
    );
    req.flash('success', 'All notifications marked as read.');
    return res.redirect('/notifications');
  } catch (err) {
    next(err);
  }
});

router.post('/:id/read', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.redirect('/notifications');
    }

    const notif = await Notification.findOneAndUpdate(
      { _id: req.params.id, userId: req.currentUser._id },
      { $set: { isRead: true, readAt: new Date() } },
      { new: true }
    ).lean();

    if (notif && notif.link && notif.link.startsWith('/')) {
      return res.redirect(notif.link);
    }
    return res.redirect('/notifications');
  } catch (err) {
    next(err);
  }
});

router.post('/preferences', requireAuth, async (req, res, next) => {
  try {
    const b = req.body;
    await User.findByIdAndUpdate(req.currentUser._id, {
      notificationPreferences: {
        newMatchingScholarship: b.newMatchingScholarship === 'on',
        newVerifiedOpportunity: b.newVerifiedOpportunity === 'on',
        upcomingDeadline: b.upcomingDeadline === 'on',
        newPrivateMessage: b.newPrivateMessage === 'on',
        groupChatMessage: b.groupChatMessage === 'on',
        applicationReminder: b.applicationReminder === 'on',
        profileCompletionReminder: b.profileCompletionReminder === 'on',
      },
    });
    req.flash('success', 'Notification preferences updated.');
    return res.redirect('/notifications');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
