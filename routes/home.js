const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const Opportunity = require('../models/Opportunity');
const StudentProfile = require('../models/StudentProfile');
const { getRedisStateClient } = require('../config/redis');
const { sanitizePublicProfile } = require('../services/profileService');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const [
      registeredStudents,
      availableOpportunities,
      verifiedOpportunities,
      verifiedTypes,
      featuredOpportunities,
      publicProfileDocs,
    ] = await Promise.all([
      User.countDocuments({ role: 'student', status: 'active' }),
      Opportunity.countDocuments({ verificationStatus: { $in: ['Verified', 'Pending Review', 'Discovered'] } }),
      Opportunity.countDocuments({ verificationStatus: 'Verified' }),
      Opportunity.distinct('type', { verificationStatus: 'Verified' }),
      Opportunity.find({ verificationStatus: 'Verified' })
        .sort({ isFeatured: -1, verifiedAt: -1, createdAt: -1 })
        .limit(6)
        .lean(),
      StudentProfile.find({ isPublic: true })
        .sort({ completionPercentage: -1, updatedAt: -1 })
        .limit(6)
        .populate('userId', 'fullName username status privacySettings isOnline lastActiveAt')
        .lean(),
    ]);

    const communityPreview = publicProfileDocs
      .map((p) => sanitizePublicProfile(p, p.userId))
      .filter(Boolean)
      .slice(0, 4);

    res.render('home/index', {
      title: 'ScholarHub — Smart Scholarship Discovery & Student Community',
      stats: {
        registeredStudents,
        availableOpportunities,
        verifiedOpportunities,
        categoryCount: verifiedTypes.length,
      },
      featuredOpportunities,
      communityPreview,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/about', (req, res) => {
  res.render('home/about', {
    title: 'About ScholarHub',
  });
});

router.get('/contact', (req, res) => {
  res.render('home/contact', {
    title: 'Contact ScholarHub',
  });
});

router.get('/privacy', (req, res) => {
  res.render('home/privacy', {
    title: 'Privacy Policy — ScholarHub',
  });
});

router.get('/terms', (req, res) => {
  res.render('home/terms', {
    title: 'Terms & Conditions — ScholarHub',
  });
});

router.get('/health', (req, res) => {
  const dbConnected = mongoose.connection.readyState === 1;
  const redisClient = getRedisStateClient();
  const payload = {
    status: dbConnected ? 'ok' : 'degraded',
    service: 'ScholarHub',
    owner: 'Mohit Kashyap',
    uptimeSeconds: Math.round(process.uptime()),
    database: dbConnected ? 'connected' : 'disconnected',
    redis: redisClient ? 'connected' : process.env.REDIS_URL ? 'reconnecting' : 'not_configured',
    timestamp: new Date().toISOString(),
  };
  res.status(dbConnected ? 200 : 503).json(payload);
});

module.exports = router;
