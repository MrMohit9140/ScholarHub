const express = require('express');
const mongoose = require('mongoose');
const SavedOpportunity = require('../models/SavedOpportunity');
const Opportunity = require('../models/Opportunity');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const savedRows = await SavedOpportunity.find({ userId: req.currentUser._id })
      .sort({ createdAt: -1 })
      .populate('opportunityId')
      .lean();

    const items = savedRows.filter((row) => Boolean(row.opportunityId));

    res.render('saved/index', {
      title: 'Saved Opportunities — ScholarHub',
      items,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, async (req, res, next) => {
  try {
    const opportunityId = req.body.opportunityId;
    if (!mongoose.Types.ObjectId.isValid(opportunityId)) {
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res.status(400).json({ error: 'Invalid opportunity ID.' });
      }
      req.flash('error', 'Invalid opportunity ID.');
      return res.redirect('/opportunities');
    }

    const opp = await Opportunity.findById(opportunityId).select('_id title').lean();
    if (!opp) {
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res.status(404).json({ error: 'Opportunity not found.' });
      }
      req.flash('error', 'Opportunity not found.');
      return res.redirect('/opportunities');
    }

    await SavedOpportunity.updateOne(
      { userId: req.currentUser._id, opportunityId: opp._id },
      { $setOnInsert: { userId: req.currentUser._id, opportunityId: opp._id } },
      { upsert: true }
    );

    if (req.xhr || req.headers.accept?.includes('application/json')) {
      return res.json({ ok: true, saved: true });
    }

    req.flash('success', `Saved "${opp.title}" to your list.`);
    return res.redirect(req.get('Referer') || '/saved');
  } catch (err) {
    next(err);
  }
});

router.delete('/:opportunityId', requireAuth, async (req, res, next) => {
  try {
    const { opportunityId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(opportunityId)) {
      return res.status(400).json({ error: 'Invalid opportunity ID.' });
    }

    await SavedOpportunity.deleteOne({
      userId: req.currentUser._id,
      opportunityId,
    });

    if (req.xhr || req.headers.accept?.includes('application/json')) {
      return res.json({ ok: true, saved: false });
    }

    req.flash('success', 'Removed opportunity from saved list.');
    return res.redirect(req.get('Referer') || '/saved');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
