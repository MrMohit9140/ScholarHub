const crypto = require('crypto');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function ensureCsrfToken(req, res, next) {
  if (req.session) {
    if (!req.session.csrfToken) {
      req.session.csrfToken = crypto.randomBytes(32).toString('hex');
    }
    res.locals.csrfToken = req.session.csrfToken;
  } else {
    res.locals.csrfToken = '';
  }
  next();
}

function verifyCsrf(req, res, next) {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  const sessionToken = req.session && req.session.csrfToken;
  const submittedToken =
    (req.body && req.body._csrf) ||
    req.headers['x-csrf-token'] ||
    (req.query && req.query._csrf);

  if (!sessionToken || typeof submittedToken !== 'string') {
    const err = new Error('Invalid or missing CSRF token. Please refresh the page and try again.');
    err.status = 403;
    err.code = 'EBADCSRFTOKEN';
    return next(err);
  }

  const bufA = Buffer.from(sessionToken, 'utf8');
  const bufB = Buffer.from(submittedToken, 'utf8');

  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    const err = new Error('Invalid CSRF token. Please refresh the page and try again.');
    err.status = 403;
    err.code = 'EBADCSRFTOKEN';
    return next(err);
  }

  return next();
}

module.exports = {
  ensureCsrfToken,
  verifyCsrf,
};
