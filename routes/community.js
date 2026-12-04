const express = require('express');
const StudentProfile = require('../models/StudentProfile');
const User = require('../models/User');
const { sanitizePublicProfile } = require('../services/profileService');

const router = express.Router();

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

router.get('/', async (req, res, next) => {
  try {
    const q = (req.query.q || '').trim();
    const interest = (req.query.interest || '').trim();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = 12;
    const skip = (page - 1) * limit;

    let matchingUserIds = null;
    if (q) {
      const re = new RegExp(escapeRegex(q), 'i');
      const users = await User.find({
        status: 'active',
        $or: [{ username: re }, { fullName: re }],
      })
        .select('_id')
        .lean();
      matchingUserIds = users.map((u) => u._id);
    }

    const profileQuery = { isPublic: true };
    if (matchingUserIds !== null) {
      profileQuery.userId = { $in: matchingUserIds };
    }
    if (interest && StudentProfile.INTEREST_OPTIONS.includes(interest)) {
      profileQuery.interests = interest;
    }

    const [totalCount, profileDocs] = await Promise.all([
      StudentProfile.countDocuments(profileQuery),
      StudentProfile.find(profileQuery)
        .sort({ completionPercentage: -1, updatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('userId', 'fullName username status privacySettings isOnline lastActiveAt')
        .lean(),
    ]);

    const students = profileDocs
      .map((p) => sanitizePublicProfile(p, p.userId))
      .filter(Boolean);

    res.render('community/index', {
      title: 'Student Community — ScholarHub',
      students,
      q,
      interest,
      interestOptions: StudentProfile.INTEREST_OPTIONS,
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

router.get('/:username', async (req, res, next) => {
  try {
    const username = String(req.params.username || '').toLowerCase().trim();
    const user = await User.findOne({ username, status: 'active' })
      .select('fullName username status privacySettings isOnline lastActiveAt')
      .lean();

    if (!user) {
      return res.status(404).render('errors/error', {
        title: 'Student Not Found',
        statusCode: 404,
        message: 'No active student account was found with that username.',
      });
    }

    const profile = await StudentProfile.findOne({ userId: user._id }).lean();
    const publicProfile = sanitizePublicProfile(profile, user);

    if (!publicProfile) {
      return res.status(403).render('errors/error', {
        title: 'Profile Is Private',
        statusCode: 403,
        message: 'This student has chosen to keep their community profile private.',
      });
    }

    res.render('community/profile', {
      title: `${publicProfile.fullName} (@${publicProfile.username}) — ScholarHub`,
      student: publicProfile,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
