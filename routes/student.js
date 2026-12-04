const express = require('express');
const { validationResult } = require('express-validator');
const User = require('../models/User');
const StudentProfile = require('../models/StudentProfile');
const Opportunity = require('../models/Opportunity');
const SavedOpportunity = require('../models/SavedOpportunity');
const Application = require('../models/Application');
const Notification = require('../models/Notification');
const { requireAuth } = require('../middleware/auth');
const { profileValidation } = require('../middleware/validation');
const { calculateCompletion, getOrCreateProfile } = require('../services/profileService');
const { evaluateMatch, getRecommendedOpportunities } = require('../services/matchingService');

const router = express.Router();

router.get('/dashboard', requireAuth, async (req, res, next) => {
  try {
    const userId = req.currentUser._id;
    const profile = await getOrCreateProfile(userId, req.currentUser.fullName);
    const completion = calculateCompletion(profile);

    const now = new Date();
    const in14Days = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

    const [
      verifiedOpportunities,
      savedCount,
      applicationCount,
      upcomingDeadlines,
      recentNotifications,
      recentlyAdded,
    ] = await Promise.all([
      Opportunity.find({ verificationStatus: 'Verified' }).lean(),
      SavedOpportunity.countDocuments({ userId }),
      Application.countDocuments({ userId }),
      Opportunity.find({
        verificationStatus: 'Verified',
        deadline: { $gte: now, $lte: in14Days },
      })
        .sort({ deadline: 1 })
        .limit(5)
        .lean(),
      Notification.find({ userId })
        .sort({ createdAt: -1 })
        .limit(5)
        .lean(),
      Opportunity.find({ verificationStatus: 'Verified' })
        .sort({ verifiedAt: -1, createdAt: -1 })
        .limit(4)
        .lean(),
    ]);

    const matchingCount = verifiedOpportunities.filter((opp) => {
      const m = evaluateMatch(profile, opp);
      return m.status === 'Eligible' || m.status === 'Potential Match';
    }).length;

    const recommended = getRecommendedOpportunities(profile, verifiedOpportunities, 5);

    res.render('student/dashboard', {
      title: 'Dashboard — ScholarHub',
      profile,
      completion,
      metrics: {
        profileCompletion: completion.percentage,
        matchingOpportunities: matchingCount,
        savedCount,
        applicationCount,
        unreadMessages: res.locals.unreadMessagesCount,
        unreadNotifications: res.locals.unreadNotificationsCount,
      },
      recommended,
      recentlyAdded,
      upcomingDeadlines,
      recentNotifications,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/profile', requireAuth, async (req, res, next) => {
  try {
    const profile = await getOrCreateProfile(req.currentUser._id, req.currentUser.fullName);
    const completion = calculateCompletion(profile);

    res.render('student/profile', {
      title: 'Student Profile — ScholarHub',
      profile,
      completion,
      educationLevels: StudentProfile.EDUCATION_LEVELS,
      categories: StudentProfile.CATEGORIES,
      incomeRanges: StudentProfile.INCOME_RANGES,
      interestOptions: StudentProfile.INTEREST_OPTIONS,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/profile', requireAuth, profileValidation, async (req, res, next) => {
  try {
    const profile = await getOrCreateProfile(req.currentUser._id, req.currentUser.fullName);
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      const completion = calculateCompletion(profile);
      return res.status(400).render('student/profile', {
        title: 'Student Profile — ScholarHub',
        errors: errors.array(),
        profile,
        completion,
        educationLevels: StudentProfile.EDUCATION_LEVELS,
        categories: StudentProfile.CATEGORIES,
        incomeRanges: StudentProfile.INCOME_RANGES,
        interestOptions: StudentProfile.INTEREST_OPTIONS,
      });
    }

    const b = req.body;

    const fullName = (b.fullName || req.currentUser.fullName || '').trim();
    profile.bio = (b.bio || '').trim();
    profile.isPublic = b.isPublic === 'on' || b.isPublic === 'true';

    profile.personal = {
      fullName,
      dateOfBirth: b.dateOfBirth ? new Date(b.dateOfBirth) : null,
      gender: b.gender || '',
      state: (b.state || '').trim(),
      district: (b.district || '').trim(),
      city: (b.city || '').trim(),
      category: b.category || '',
      disabilityStatus: b.disabilityStatus || 'None',
    };

    profile.academic = {
      educationLevel: b.educationLevel || '',
      degreeCourse: (b.degreeCourse || '').trim(),
      branchStream: (b.branchStream || '').trim(),
      specialization: (b.specialization || '').trim(),
      collegeInstitution: (b.collegeInstitution || '').trim(),
      institutionType: b.institutionType || '',
      currentAcademicYear: b.currentAcademicYear ? Number(b.currentAcademicYear) : null,
      passingYear: b.passingYear ? Number(b.passingYear) : null,
      percentage: b.percentage !== '' && b.percentage !== undefined ? Number(b.percentage) : null,
      cgpa: b.cgpa !== '' && b.cgpa !== undefined ? Number(b.cgpa) : null,
    };

    profile.financial = {
      annualFamilyIncome:
        b.annualFamilyIncome !== '' && b.annualFamilyIncome !== undefined
          ? Number(b.annualFamilyIncome)
          : null,
      incomeRange: b.incomeRange || '',
      incomeCertificateAvailable:
        b.incomeCertificateAvailable === 'on' || b.incomeCertificateAvailable === 'true',
    };

    profile.additionalEligibility = {
      firstGenerationStudent: b.firstGenerationStudent === 'on',
      singleParentFamily: b.singleParentFamily === 'on',
      orphanStatus: b.orphanStatus === 'on',
      defencePersonnelWard: b.defencePersonnelWard === 'on',
      ruralBackground: b.ruralBackground === 'on',
    };

    const rawInterests = Array.isArray(b.interests)
      ? b.interests
      : b.interests
      ? [b.interests]
      : [];
    profile.interests = rawInterests.filter((i) =>
      StudentProfile.INTEREST_OPTIONS.includes(i)
    );

    const completion = calculateCompletion(profile);
    profile.completionPercentage = completion.percentage;
    await profile.save();

    await User.findByIdAndUpdate(req.currentUser._id, {
      fullName: fullName || req.currentUser.fullName,
      'privacySettings.showOnlineStatus': b.showOnlineStatus === 'on',
      'privacySettings.showLastActive': b.showLastActive === 'on',
      'privacySettings.allowMessagesFrom':
        b.allowMessagesFrom === 'community' ? 'community' : 'everyone',
    });

    req.flash('success', `Profile saved successfully (${completion.percentage}% complete).`);
    return res.redirect('/profile');
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
