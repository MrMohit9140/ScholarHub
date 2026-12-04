const express = require('express');
const mongoose = require('mongoose');
const { validationResult } = require('express-validator');
const User = require('../models/User');
const StudentProfile = require('../models/StudentProfile');
const Opportunity = require('../models/Opportunity');
const OpportunitySource = require('../models/OpportunitySource');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const Report = require('../models/Report');
const { requireAuth } = require('../middleware/auth');
const { requireAdmin } = require('../middleware/admin');
const { opportunityValidation, sourceValidation } = require('../middleware/validation');
const {
  discoverFromSource,
  runAllActiveSources,
  markExpiredOpportunities,
} = require('../services/opportunityDiscoveryService');
const { notifyMatchingStudentsForOpportunity } = require('../services/notificationService');

const router = express.Router();

router.use(requireAuth, requireAdmin);

function splitCsv(val) {
  return String(val || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

router.get('/', async (req, res, next) => {
  try {
    const [
      registeredUsers,
      studentProfiles,
      totalOpportunities,
      verifiedOpportunities,
      pendingOpportunities,
      expiredOpportunities,
      activeConversations,
      totalMessages,
      openReports,
      activeSources,
      recentPending,
    ] = await Promise.all([
      User.countDocuments({}),
      StudentProfile.countDocuments({}),
      Opportunity.countDocuments({}),
      Opportunity.countDocuments({ verificationStatus: 'Verified' }),
      Opportunity.countDocuments({ verificationStatus: { $in: ['Discovered', 'Pending Review'] } }),
      Opportunity.countDocuments({ verificationStatus: 'Expired' }),
      Conversation.countDocuments({}),
      Message.countDocuments({}),
      Report.countDocuments({ status: 'open' }),
      OpportunitySource.countDocuments({ isActive: true }),
      Opportunity.find({ verificationStatus: { $in: ['Discovered', 'Pending Review'] } })
        .sort({ createdAt: -1 })
        .limit(6)
        .lean(),
    ]);

    res.render('admin/dashboard', {
      title: 'Admin Dashboard — ScholarHub',
      metrics: {
        registeredUsers,
        studentProfiles,
        totalOpportunities,
        verifiedOpportunities,
        pendingOpportunities,
        expiredOpportunities,
        activeConversations,
        totalMessages,
        openReports,
        activeSources,
      },
      recentPending,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/opportunities', async (req, res, next) => {
  try {
    const statusFilter = (req.query.status || '').trim();
    const q = (req.query.q || '').trim();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = 15;
    const skip = (page - 1) * limit;

    const query = {};
    if (statusFilter && Opportunity.VERIFICATION_STATUSES.includes(statusFilter)) {
      query.verificationStatus = statusFilter;
    }
    if (q) {
      const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ title: re }, { provider: re }, { category: re }];
    }

    const [totalCount, opportunities, sources] = await Promise.all([
      Opportunity.countDocuments(query),
      Opportunity.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      OpportunitySource.find({}).sort({ createdAt: -1 }).lean(),
    ]);

    res.render('admin/opportunities', {
      title: 'Manage Opportunities & Sources — ScholarHub Admin',
      opportunities,
      sources,
      statusFilter,
      q,
      opportunityTypes: Opportunity.OPPORTUNITY_TYPES,
      verificationStatuses: Opportunity.VERIFICATION_STATUSES,
      adapterTypes: OpportunitySource.ADAPTER_TYPES,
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

router.post('/opportunities', opportunityValidation, async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      req.flash('error', errors.array()[0].msg);
      return res.redirect('/admin/opportunities');
    }

    const b = req.body;
    const shouldVerify = b.verificationStatus === 'Verified';
    const opp = await Opportunity.create({
      title: b.title.trim(),
      provider: b.provider.trim(),
      type: b.type,
      category: (b.category || 'General').trim(),
      description: b.description.trim(),
      amountOrBenefit: (b.amountOrBenefit || '').trim(),
      officialApplyUrl: b.officialApplyUrl.trim(),
      applicationStartDate: b.applicationStartDate ? new Date(b.applicationStartDate) : null,
      deadline: b.deadline ? new Date(b.deadline) : null,
      requiredDocuments: splitCsv(b.requiredDocuments),
      eligibility: {
        educationLevels: splitCsv(b.educationLevels),
        courses: splitCsv(b.courses),
        fields: splitCsv(b.fields),
        states: splitCsv(b.states),
        categories: splitCsv(b.categories),
        minPercentage: b.minPercentage ? Number(b.minPercentage) : null,
        minCgpa: b.minCgpa ? Number(b.minCgpa) : null,
        maxFamilyIncome: b.maxFamilyIncome ? Number(b.maxFamilyIncome) : null,
        summary: (b.eligibilitySummary || '').trim(),
      },
      verificationStatus: shouldVerify ? 'Verified' : 'Pending Review',
      verifiedBy: shouldVerify ? req.currentUser._id : null,
      verifiedAt: shouldVerify ? new Date() : null,
      isFeatured: b.isFeatured === 'on',
      createdBy: req.currentUser._id,
      sourceInfo: {
        sourceName: 'Admin Entry',
        lastUpdatedAt: new Date(),
      },
    });

    if (shouldVerify) {
      notifyMatchingStudentsForOpportunity(opp).catch(() => {});
    }

    req.flash('success', `Opportunity "${opp.title}" added.`);
    return res.redirect('/admin/opportunities');
  } catch (err) {
    next(err);
  }
});

router.get('/opportunities/:id/edit', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      req.flash('error', 'Invalid opportunity ID.');
      return res.redirect('/admin/opportunities');
    }
    const opportunity = await Opportunity.findById(req.params.id).lean();
    if (!opportunity) {
      req.flash('error', 'Opportunity not found.');
      return res.redirect('/admin/opportunities');
    }

    res.render('admin/editOpportunity', {
      title: `Edit ${opportunity.title} — ScholarHub Admin`,
      opportunity,
      opportunityTypes: Opportunity.OPPORTUNITY_TYPES,
      verificationStatuses: Opportunity.VERIFICATION_STATUSES,
    });
  } catch (err) {
    next(err);
  }
});

router.put('/opportunities/:id', opportunityValidation, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      req.flash('error', 'Invalid opportunity ID.');
      return res.redirect('/admin/opportunities');
    }

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      req.flash('error', errors.array()[0].msg);
      return res.redirect(`/admin/opportunities/${req.params.id}/edit`);
    }

    const b = req.body;
    const opp = await Opportunity.findById(req.params.id);
    if (!opp) {
      req.flash('error', 'Opportunity not found.');
      return res.redirect('/admin/opportunities');
    }

    const wasVerified = opp.verificationStatus === 'Verified';
    opp.title = b.title.trim();
    opp.provider = b.provider.trim();
    opp.type = b.type;
    opp.category = (b.category || 'General').trim();
    opp.description = b.description.trim();
    opp.amountOrBenefit = (b.amountOrBenefit || '').trim();
    opp.officialApplyUrl = b.officialApplyUrl.trim();
    opp.applicationStartDate = b.applicationStartDate ? new Date(b.applicationStartDate) : null;
    opp.deadline = b.deadline ? new Date(b.deadline) : null;
    opp.requiredDocuments = splitCsv(b.requiredDocuments);
    opp.eligibility = {
      ...opp.eligibility,
      educationLevels: splitCsv(b.educationLevels),
      courses: splitCsv(b.courses),
      fields: splitCsv(b.fields),
      states: splitCsv(b.states),
      categories: splitCsv(b.categories),
      minPercentage: b.minPercentage ? Number(b.minPercentage) : null,
      minCgpa: b.minCgpa ? Number(b.minCgpa) : null,
      maxFamilyIncome: b.maxFamilyIncome ? Number(b.maxFamilyIncome) : null,
      summary: (b.eligibilitySummary || '').trim(),
    };
    opp.isFeatured = b.isFeatured === 'on';
    if (Opportunity.VERIFICATION_STATUSES.includes(b.verificationStatus)) {
      opp.verificationStatus = b.verificationStatus;
      if (b.verificationStatus === 'Verified' && !wasVerified) {
        opp.verifiedBy = req.currentUser._id;
        opp.verifiedAt = new Date();
      }
    }
    opp.sourceInfo.lastUpdatedAt = new Date();
    await opp.save();

    if (opp.verificationStatus === 'Verified' && !wasVerified) {
      notifyMatchingStudentsForOpportunity(opp).catch(() => {});
    }

    req.flash('success', `Updated "${opp.title}".`);
    return res.redirect('/admin/opportunities');
  } catch (err) {
    next(err);
  }
});

router.delete('/opportunities/:id', async (req, res, next) => {
  try {
    if (mongoose.Types.ObjectId.isValid(req.params.id)) {
      await Opportunity.findByIdAndDelete(req.params.id);
    }
    req.flash('success', 'Opportunity deleted.');
    return res.redirect('/admin/opportunities');
  } catch (err) {
    next(err);
  }
});

router.post('/opportunities/:id/verify', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.redirect('/admin/opportunities');
    }
    const opp = await Opportunity.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          verificationStatus: 'Verified',
          verifiedBy: req.currentUser._id,
          verifiedAt: new Date(),
          rejectionReason: '',
        },
      },
      { new: true }
    );

    if (opp) {
      notifyMatchingStudentsForOpportunity(opp).catch(() => {});
      req.flash('success', `Verified "${opp.title}".`);
    }
    return res.redirect('/admin/opportunities');
  } catch (err) {
    next(err);
  }
});

router.post('/opportunities/:id/reject', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.redirect('/admin/opportunities');
    }
    const opp = await Opportunity.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          verificationStatus: 'Rejected',
          rejectionReason: String(req.body.rejectionReason || 'Did not meet verification criteria').trim(),
          isFeatured: false,
        },
      },
      { new: true }
    );
    if (opp) {
      req.flash('success', `Rejected "${opp.title}".`);
    }
    return res.redirect('/admin/opportunities');
  } catch (err) {
    next(err);
  }
});

router.post('/opportunities/:id/feature', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.redirect('/admin/opportunities');
    }
    const opp = await Opportunity.findById(req.params.id);
    if (opp) {
      opp.isFeatured = !opp.isFeatured;
      await opp.save();
      req.flash('success', `${opp.isFeatured ? 'Featured' : 'Unfeatured'} "${opp.title}".`);
    }
    return res.redirect('/admin/opportunities');
  } catch (err) {
    next(err);
  }
});

router.post('/sources', sourceValidation, async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      req.flash('error', errors.array()[0].msg);
      return res.redirect('/admin/opportunities#sources');
    }

    await OpportunitySource.create({
      name: req.body.name.trim(),
      adapterType: req.body.adapterType,
      sourceUrl: req.body.sourceUrl.trim(),
      defaultType: req.body.defaultType || 'Scholarship',
      fetchIntervalMinutes: Number(req.body.fetchIntervalMinutes) || 360,
      isActive: true,
      createdBy: req.currentUser._id,
    });

    req.flash('success', `External discovery source "${req.body.name}" added.`);
    return res.redirect('/admin/opportunities#sources');
  } catch (err) {
    if (err && err.code === 11000) {
      req.flash('error', 'A discovery source with this URL already exists.');
      return res.redirect('/admin/opportunities#sources');
    }
    next(err);
  }
});

router.post('/sources/:id/sync', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.redirect('/admin/opportunities#sources');
    }
    const result = await discoverFromSource(req.params.id);
    if (result.status === 'success') {
      req.flash(
        'success',
        `Synced "${result.sourceName}": ${result.imported} imported, ${result.updated} updated, ${result.skippedDuplicates} duplicates skipped.`
      );
    } else {
      req.flash('error', `Sync failed for "${result.sourceName}": ${result.error}`);
    }
    return res.redirect('/admin/opportunities#sources');
  } catch (err) {
    next(err);
  }
});

router.post('/sources/:id/toggle', async (req, res, next) => {
  try {
    if (mongoose.Types.ObjectId.isValid(req.params.id)) {
      const source = await OpportunitySource.findById(req.params.id);
      if (source) {
        source.isActive = !source.isActive;
        await source.save();
        req.flash('success', `Source "${source.name}" ${source.isActive ? 'activated' : 'paused'}.`);
      }
    }
    return res.redirect('/admin/opportunities#sources');
  } catch (err) {
    next(err);
  }
});

router.delete('/sources/:id', async (req, res, next) => {
  try {
    if (mongoose.Types.ObjectId.isValid(req.params.id)) {
      await OpportunitySource.findByIdAndDelete(req.params.id);
      req.flash('success', 'Discovery source deleted.');
    }
    return res.redirect('/admin/opportunities#sources');
  } catch (err) {
    next(err);
  }
});

router.post('/discovery/run-all', async (req, res, next) => {
  try {
    const summary = await runAllActiveSources();
    if (!summary.liveDiscoveryActive) {
      req.flash('info', summary.message);
    } else {
      req.flash('success', `Ran discovery across ${summary.configuredSources} active source(s).`);
    }
    return res.redirect('/admin/opportunities#sources');
  } catch (err) {
    next(err);
  }
});

router.post('/discovery/expire', async (req, res, next) => {
  try {
    const { expiredCount } = await markExpiredOpportunities();
    req.flash('success', `Marked ${expiredCount} past-deadline opportunity(s) as Expired.`);
    return res.redirect('/admin/opportunities');
  } catch (err) {
    next(err);
  }
});

router.get('/users', async (req, res, next) => {
  try {
    const q = (req.query.q || '').trim();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = 20;
    const skip = (page - 1) * limit;

    const userQuery = {};
    if (q) {
      const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      userQuery.$or = [{ fullName: re }, { username: re }, { email: re }];
    }

    const [totalCount, users, reports] = await Promise.all([
      User.countDocuments(userQuery),
      User.find(userQuery)
        .select('-passwordHash')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Report.find({})
        .sort({ status: 1, createdAt: -1 })
        .limit(30)
        .populate('reporterId', 'fullName username')
        .populate('reportedUserId', 'fullName username status')
        .populate('reportedMessageId', 'messageText deletedAt')
        .populate('reportedConversationId', 'groupName conversationType')
        .lean(),
    ]);

    res.render('admin/users', {
      title: 'Users & Moderation — ScholarHub Admin',
      users,
      reports,
      q,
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

router.post('/users/:id/suspend', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.redirect('/admin/users');
    }
    if (String(req.params.id) === String(req.currentUser._id)) {
      req.flash('error', 'You cannot suspend your own administrator account.');
      return res.redirect('/admin/users');
    }
    await User.findByIdAndUpdate(req.params.id, {
      status: 'suspended',
      isOnline: false,
      suspensionReason: String(req.body.reason || 'Violated community guidelines').trim(),
    });
    req.flash('success', 'User account suspended.');
    return res.redirect('/admin/users');
  } catch (err) {
    next(err);
  }
});

router.post('/users/:id/activate', async (req, res, next) => {
  try {
    if (mongoose.Types.ObjectId.isValid(req.params.id)) {
      await User.findByIdAndUpdate(req.params.id, {
        status: 'active',
        suspensionReason: '',
      });
      req.flash('success', 'User account reactivated.');
    }
    return res.redirect('/admin/users');
  } catch (err) {
    next(err);
  }
});

router.post('/reports/:id/resolve', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.redirect('/admin/users');
    }
    const status = ['reviewed', 'resolved', 'dismissed'].includes(req.body.status)
      ? req.body.status
      : 'resolved';
    await Report.findByIdAndUpdate(req.params.id, {
      status,
      reviewedBy: req.currentUser._id,
      adminNotes: String(req.body.adminNotes || '').trim(),
      resolvedAt: new Date(),
    });
    req.flash('success', `Report marked as ${status}.`);
    return res.redirect('/admin/users');
  } catch (err) {
    next(err);
  }
});

router.delete('/messages/:id', async (req, res, next) => {
  try {
    if (mongoose.Types.ObjectId.isValid(req.params.id)) {
      await Message.findByIdAndUpdate(req.params.id, {
        messageText: '[Message removed by administrator]',
        deletedAt: new Date(),
      });
      req.flash('success', 'Reported message moderated.');
    }
    return res.redirect('/admin/users');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
