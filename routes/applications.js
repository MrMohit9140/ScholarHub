const express = require('express');
const mongoose = require('mongoose');
const { validationResult } = require('express-validator');
const Application = require('../models/Application');
const Opportunity = require('../models/Opportunity');
const { requireAuth } = require('../middleware/auth');
const { applicationValidation } = require('../middleware/validation');

const router = express.Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const statusFilter = (req.query.status || '').trim();
    const query = { userId: req.currentUser._id };
    if (statusFilter && Application.APPLICATION_STATUSES.includes(statusFilter)) {
      query.status = statusFilter;
    }

    const applications = await Application.find(query)
      .sort({ updatedAt: -1 })
      .populate('opportunityId')
      .lean();

    const validApps = applications.filter((a) => Boolean(a.opportunityId));

    res.render('applications/index', {
      title: 'Application Tracker — ScholarHub',
      applications: validApps,
      statuses: Application.APPLICATION_STATUSES,
      statusFilter,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, applicationValidation, async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      req.flash('error', errors.array()[0].msg);
      return res.redirect(req.get('Referer') || '/applications');
    }

    const { opportunityId, status, notes } = req.body;
    const opp = await Opportunity.findById(opportunityId).select('_id title').lean();
    if (!opp) {
      req.flash('error', 'Opportunity not found.');
      return res.redirect('/opportunities');
    }

    const update = {
      status,
      notes: (notes || '').trim(),
      sourceNotice: 'Student-maintained tracker',
    };
    if (status === 'Applied') {
      update.appliedAt = new Date();
    }

    await Application.findOneAndUpdate(
      { userId: req.currentUser._id, opportunityId: opp._id },
      { $set: update },
      { upsert: true, new: true }
    );

    req.flash('success', `Application status updated to "${status}" for ${opp.title}.`);
    return res.redirect(req.get('Referer') || '/applications');
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      req.flash('error', 'Invalid application ID.');
      return res.redirect('/applications');
    }

    await Application.deleteOne({
      _id: req.params.id,
      userId: req.currentUser._id,
    });

    req.flash('success', 'Removed entry from application tracker.');
    return res.redirect('/applications');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
