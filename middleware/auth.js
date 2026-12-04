const User = require('../models/User');
const Notification = require('../models/Notification');
const Conversation = require('../models/Conversation');

async function attachCurrentUser(req, res, next) {
  res.locals.currentUser = null;
  res.locals.isAuthenticated = false;
  res.locals.unreadNotificationsCount = 0;
  res.locals.unreadMessagesCount = 0;
  res.locals.currentPath = req.path;

  if (!req.session || !req.session.userId) {
    return next();
  }

  try {
    const user = await User.findById(req.session.userId)
      .select('-passwordHash')
      .lean();

    if (!user || user.status === 'suspended') {
      req.session.destroy(() => {});
      return next();
    }

    req.currentUser = user;
    res.locals.currentUser = user;
    res.locals.isAuthenticated = true;

    const [unreadNotificationsCount, conversations] = await Promise.all([
      Notification.countDocuments({ userId: user._id, isRead: false }),
      Conversation.find({ participants: user._id }).select('unreadCounts').lean(),
    ]);

    const uid = String(user._id);
    let unreadMessagesCount = 0;
    for (const conv of conversations) {
      if (conv.unreadCounts && conv.unreadCounts[uid]) {
        unreadMessagesCount += Number(conv.unreadCounts[uid]) || 0;
      }
    }

    res.locals.unreadNotificationsCount = unreadNotificationsCount;
    res.locals.unreadMessagesCount = unreadMessagesCount;
    return next();
  } catch (err) {
    return next(err);
  }
}

function requireAuth(req, res, next) {
  if (req.currentUser) {
    return next();
  }

  const wantsJson =
    req.xhr ||
    req.originalUrl.startsWith('/api/') ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  if (wantsJson) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  req.flash('error', 'Please sign in to access that page.');
  const nextUrl = encodeURIComponent(req.originalUrl || '/dashboard');
  return res.redirect(`/login?next=${nextUrl}`);
}

function redirectIfAuthenticated(req, res, next) {
  if (req.currentUser) {
    return res.redirect('/dashboard');
  }
  return next();
}

module.exports = {
  attachCurrentUser,
  requireAuth,
  redirectIfAuthenticated,
};
