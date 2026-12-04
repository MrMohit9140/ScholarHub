const express = require('express');
const mongoose = require('mongoose');
const Opportunity = require('../models/Opportunity');
const StudentProfile = require('../models/StudentProfile');
const SavedOpportunity = require('../models/SavedOpportunity');
const Application = require('../models/Application');
const { evaluateMatch } = require('../services/matchingService');

const router = express.Router();

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

router.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = 12;
    const skip = (page - 1) * limit;

    const filters = {
      q: (req.query.q || '').trim(),
      type: (req.query.type || '').trim(),
      educationLevel: (req.query.educationLevel || '').trim(),
      state: (req.query.state || '').trim(),
      course: (req.query.course || '').trim(),
      category: (req.query.category || '').trim(),
      minPercentage: req.query.minPercentage ? Number(req.query.minPercentage) : null,
      maxFamilyIncome: req.query.maxFamilyIncome ? Number(req.query.maxFamilyIncome) : null,
      deadlineBefore: (req.query.deadlineBefore || '').trim(),
      verifiedStatus: (req.query.verifiedStatus || 'Verified').trim(),
    };

    const query = {};

    if (filters.verifiedStatus === 'All') {
      query.verificationStatus = { $ne: 'Rejected' };
    } else if (Opportunity.VERIFICATION_STATUSES.includes(filters.verifiedStatus)) {
      query.verificationStatus = filters.verifiedStatus;
    } else {
      query.verificationStatus = 'Verified';
    }

    if (filters.type && Opportunity.OPPORTUNITY_TYPES.includes(filters.type)) {
      query.type = filters.type;
    }

    if (filters.educationLevel) {
      query['eligibility.educationLevels'] = {
        $in: [new RegExp(`^${escapeRegex(filters.educationLevel)}$`, 'i'), /^all$/i],
      };
    }

    if (filters.state) {
      query['eligibility.states'] = {
        $in: [
          new RegExp(escapeRegex(filters.state), 'i'),
          /^all$/i,
          /^all india$/i,
        ],
      };
    }

    if (filters.course) {
      const re = new RegExp(escapeRegex(filters.course), 'i');
      query.$and = query.$and || [];
      query.$and.push({
        $or: [
          { 'eligibility.courses': re },
          { 'eligibility.fields': re },
          { title: re },
        ],
      });
    }

    if (filters.category) {
      const re = new RegExp(escapeRegex(filters.category), 'i');
      query.$and = query.$and || [];
      query.$and.push({
        $or: [
          { category: re },
          { 'eligibility.categories': re },
        ],
      });
    }

    if (filters.minPercentage !== null && !Number.isNaN(filters.minPercentage)) {
      query.$and = query.$and || [];
      query.$and.push({
        $or: [
          { 'eligibility.minPercentage': null },
          { 'eligibility.minPercentage': { $lte: filters.minPercentage } },
        ],
      });
    }

    if (filters.maxFamilyIncome !== null && !Number.isNaN(filters.maxFamilyIncome)) {
      query.$and = query.$and || [];
      query.$and.push({
        $or: [
          { 'eligibility.maxFamilyIncome': null },
          { 'eligibility.maxFamilyIncome': { $gte: filters.maxFamilyIncome } },
        ],
      });
    }

    if (filters.deadlineBefore) {
      const dt = new Date(filters.deadlineBefore);
      if (!Number.isNaN(dt.getTime())) {
        query.deadline = { $lte: dt, $gte: new Date() };
      }
    }

    if (filters.q) {
      const re = new RegExp(escapeRegex(filters.q), 'i');
      query.$and = query.$and || [];
      query.$and.push({
        $or: [
          { title: re },
          { provider: re },
          { description: re },
          { category: re },
          { 'eligibility.courses': re },
        ],
      });
    }

    const [totalCount, opportunities] = await Promise.all([
      Opportunity.countDocuments(query),
      Opportunity.find(query)
        .sort({ isFeatured: -1, deadline: 1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    let profile = null;
    let savedSet = new Set();
    if (req.currentUser) {
      const [p, savedRows] = await Promise.all([
        StudentProfile.findOne({ userId: req.currentUser._id }).lean(),
        SavedOpportunity.find({
          userId: req.currentUser._id,
          opportunityId: { $in: opportunities.map((o) => o._id) },
        })
          .select('opportunityId')
          .lean(),
      ]);
      profile = p;
      savedSet = new Set(savedRows.map((r) => String(r.opportunityId)));
    }

    const items = opportunities.map((opp) => ({
      ...opp,
      isSaved: savedSet.has(String(opp._id)),
      match: req.currentUser ? evaluateMatch(profile, opp) : null,
    }));

    const totalPages = Math.max(1, Math.ceil(totalCount / limit));

    res.render('opportunities/index', {
      title: 'Opportunities — ScholarHub',
      items,
      filters,
      pagination: {
        page,
        totalPages,
        totalCount,
      },
      opportunityTypes: Opportunity.OPPORTUNITY_TYPES,
      educationLevels: StudentProfile.EDUCATION_LEVELS,
      categories: StudentProfile.CATEGORIES,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).render('errors/error', {
        title: 'Opportunity Not Found',
        statusCode: 404,
        message: 'The requested opportunity ID is invalid.',
      });
    }

    const opportunity = await Opportunity.findById(req.params.id).lean();
    if (!opportunity) {
      return res.status(404).render('errors/error', {
        title: 'Opportunity Not Found',
        statusCode: 404,
        message: 'This opportunity could not be found.',
      });
    }

    let match = null;
    let isSaved = false;
    let application = null;

    if (req.currentUser) {
      const [profile, savedRow, appRow] = await Promise.all([
        StudentProfile.findOne({ userId: req.currentUser._id }).lean(),
        SavedOpportunity.findOne({
          userId: req.currentUser._id,
          opportunityId: opportunity._id,
        }).lean(),
        Application.findOne({
          userId: req.currentUser._id,
          opportunityId: opportunity._id,
        }).lean(),
      ]);
      match = evaluateMatch(profile, opportunity);
      isSaved = Boolean(savedRow);
      application = appRow;
    }

    res.render('opportunities/detail', {
      title: `${opportunity.title} — ScholarHub`,
      opportunity,
      match,
      isSaved,
      application,
      applicationStatuses: Application.APPLICATION_STATUSES,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
