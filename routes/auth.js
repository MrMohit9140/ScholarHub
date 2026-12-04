const express = require('express');
const rateLimit = require('express-rate-limit');
const { validationResult } = require('express-validator');
const User = require('../models/User');
const { getOrCreateProfile } = require('../services/profileService');
const { redirectIfAuthenticated } = require('../middleware/auth');
const { registerValidation, loginValidation } = require('../middleware/validation');

const router = express.Router();

const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test' && process.env.ENABLE_TEST_RATE_LIMIT !== 'true',
  handler: (req, res) => {
    req.flash('error', 'Too many login attempts. Please wait 15 minutes and try again.');
    res.status(429).redirect('/login');
  },
});

function sanitizeNextUrl(nextParam) {
  if (typeof nextParam !== 'string') return '/dashboard';
  if (!nextParam.startsWith('/') || nextParam.startsWith('//')) {
    return '/dashboard';
  }
  return nextParam;
}

router.get('/register', redirectIfAuthenticated, (req, res) => {
  res.render('auth/register', {
    title: 'Create Account — ScholarHub',
    formData: {},
  });
});

router.post('/register', redirectIfAuthenticated, registerValidation, async (req, res, next) => {
  try {
    const errors = validationResult(req);
    const { fullName, username, email, password } = req.body;

    if (!errors.isEmpty()) {
      return res.status(400).render('auth/register', {
        title: 'Create Account — ScholarHub',
        errors: errors.array(),
        formData: { fullName, username, email },
      });
    }

    const existing = await User.findOne({
      $or: [{ email: email.toLowerCase() }, { username: username.toLowerCase() }],
    }).lean();

    if (existing) {
      const conflictMsg =
        existing.email === email.toLowerCase()
          ? 'An account with this email already exists.'
          : 'This username is already taken.';
      return res.status(409).render('auth/register', {
        title: 'Create Account — ScholarHub',
        errors: [{ msg: conflictMsg }],
        formData: { fullName, username, email },
      });
    }

    const passwordHash = await User.hashPassword(password);
    const user = await User.create({
      fullName: fullName.trim(),
      username: username.toLowerCase().trim(),
      email: email.toLowerCase().trim(),
      passwordHash,
      role: 'student',
    });

    await getOrCreateProfile(user._id, user.fullName);

    const csrfToken = req.session.csrfToken;
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.userId = String(user._id);
      req.session.csrfToken = csrfToken;
      req.flash('success', `Welcome to ScholarHub, ${user.fullName}! Complete your profile to unlock personalized matches.`);
      return res.redirect('/dashboard');
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/login', redirectIfAuthenticated, (req, res) => {
  res.render('auth/login', {
    title: 'Sign In — ScholarHub',
    nextUrl: sanitizeNextUrl(req.query.next),
    formData: {},
  });
});

router.post('/login', redirectIfAuthenticated, loginRateLimiter, loginValidation, async (req, res, next) => {
  try {
    const errors = validationResult(req);
    const { identifier, password } = req.body;
    const nextUrl = sanitizeNextUrl(req.body.next);

    if (!errors.isEmpty()) {
      return res.status(400).render('auth/login', {
        title: 'Sign In — ScholarHub',
        errors: errors.array(),
        nextUrl,
        formData: { identifier },
      });
    }

    const normalized = identifier.trim().toLowerCase();
    const user = await User.findOne({
      $or: [{ email: normalized }, { username: normalized }],
    }).select('+passwordHash');

    if (!user) {
      return res.status(401).render('auth/login', {
        title: 'Sign In — ScholarHub',
        errors: [{ msg: 'Invalid email/username or password.' }],
        nextUrl,
        formData: { identifier },
      });
    }

    if (user.status === 'suspended') {
      return res.status(403).render('auth/login', {
        title: 'Sign In — ScholarHub',
        errors: [
          {
            msg: user.suspensionReason
              ? `Account suspended: ${user.suspensionReason}`
              : 'Your account has been suspended by an administrator.',
          },
        ],
        nextUrl,
        formData: { identifier },
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).render('auth/login', {
        title: 'Sign In — ScholarHub',
        errors: [{ msg: 'Invalid email/username or password.' }],
        nextUrl,
        formData: { identifier },
      });
    }

    user.lastActiveAt = new Date();
    await user.save();

    const csrfToken = req.session.csrfToken;
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.userId = String(user._id);
      req.session.csrfToken = csrfToken;
      req.flash('success', `Welcome back, ${user.fullName}!`);
      if (user.role === 'admin' && nextUrl === '/dashboard') {
        return res.redirect('/admin');
      }
      return res.redirect(nextUrl);
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/logout', (req, res, next) => {
  if (!req.session) {
    return res.redirect('/');
  }
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('scholarhub.sid');
    return res.redirect('/');
  });
});

module.exports = router;
