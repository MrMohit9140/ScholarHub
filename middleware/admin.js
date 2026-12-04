function requireAdmin(req, res, next) {
  if (!req.currentUser) {
    const wantsJson =
      req.xhr ||
      req.originalUrl.startsWith('/api/') ||
      (req.headers.accept && req.headers.accept.includes('application/json'));

    if (wantsJson) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    req.flash('error', 'Please log in with an administrator account.');
    return res.redirect('/login');
  }

  if (req.currentUser.role !== 'admin' || req.currentUser.status !== 'active') {
    const wantsJson =
      req.xhr ||
      req.originalUrl.startsWith('/api/') ||
      (req.headers.accept && req.headers.accept.includes('application/json'));

    if (wantsJson) {
      return res.status(403).json({ error: 'Administrator access required' });
    }
    return res.status(403).render('errors/error', {
      title: 'Access Denied',
      statusCode: 403,
      message: 'You do not have administrator permissions to view this resource.',
    });
  }

  return next();
}

module.exports = {
  requireAdmin,
};
