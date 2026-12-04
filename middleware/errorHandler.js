function notFoundHandler(req, res) {
  const wantsJson =
    req.xhr ||
    req.originalUrl.startsWith('/api/') ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  if (wantsJson) {
    return res.status(404).json({ error: 'Route not found' });
  }

  return res.status(404).render('errors/error', {
    title: 'Page Not Found',
    statusCode: 404,
    message: 'The page you are looking for does not exist or may have been moved.',
  });
}

function globalErrorHandler(err, req, res, _next) {
  const statusCode = err.status || err.statusCode || 500;
  const isProd = process.env.NODE_ENV === 'production';

  if (statusCode >= 500) {
    console.error('[ErrorHandler]', {
      method: req.method,
      path: req.originalUrl,
      message: err.message,
      stack: isProd ? undefined : err.stack,
    });
  }

  const wantsJson =
    req.xhr ||
    req.originalUrl.startsWith('/api/') ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  const safeMessage =
    statusCode === 500 && isProd
      ? 'An unexpected server error occurred. Please try again later.'
      : err.message || 'Something went wrong.';

  if (wantsJson) {
    return res.status(statusCode).json({ error: safeMessage });
  }

  if (err.code === 'EBADCSRFTOKEN') {
    if (req.flash) {
      req.flash('error', safeMessage);
    }
    return res.status(403).render('errors/error', {
      title: 'Security Verification Failed',
      statusCode: 403,
      message: safeMessage,
    });
  }

  return res.status(statusCode).render('errors/error', {
    title: statusCode === 403 ? 'Access Denied' : 'Error',
    statusCode,
    message: safeMessage,
  });
}

module.exports = {
  notFoundHandler,
  globalErrorHandler,
};
