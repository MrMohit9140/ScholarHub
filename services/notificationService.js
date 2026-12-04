const Notification = require('../models/Notification');
const User = require('../models/User');
const StudentProfile = require('../models/StudentProfile');
const Opportunity = require('../models/Opportunity');
const SavedOpportunity = require('../models/SavedOpportunity');
const Application = require('../models/Application');
const { evaluateMatch } = require('./matchingService');

const TYPE_TO_PREF_KEY = {
  new_matching_scholarship: 'newMatchingScholarship',
  new_verified_opportunity: 'newVerifiedOpportunity',
  upcoming_deadline: 'upcomingDeadline',
  new_private_message: 'newPrivateMessage',
  group_chat_message: 'groupChatMessage',
  application_reminder: 'applicationReminder',
  profile_completion_reminder: 'profileCompletionReminder',
};

async function createNotification({
  userId,
  type,
  title,
  message,
  link = '',
  relatedOpportunityId = null,
  relatedConversationId = null,
  dedupeKey = undefined,
}) {
  const user = await User.findById(userId).select('status notificationPreferences').lean();
  if (!user || user.status !== 'active') return null;

  const prefKey = TYPE_TO_PREF_KEY[type];
  if (prefKey && user.notificationPreferences && user.notificationPreferences[prefKey] === false) {
    return null;
  }

  try {
    if (dedupeKey) {
      const existing = await Notification.findOne({ userId, dedupeKey }).lean();
      if (existing) return existing;
    }

    return await Notification.create({
      userId,
      type,
      title,
      message,
      link,
      relatedOpportunityId,
      relatedConversationId,
      dedupeKey,
    });
  } catch (err) {
    if (err && err.code === 11000) {
      return null;
    }
    throw err;
  }
}

async function notifyMatchingStudentsForOpportunity(opportunity) {
  if (!opportunity || opportunity.verificationStatus !== 'Verified') {
    return { sent: 0 };
  }

  const profiles = await StudentProfile.find({}).lean();
  let sent = 0;

  for (const profile of profiles) {
    const match = evaluateMatch(profile, opportunity);
    if (match.status === 'Eligible' || (match.status === 'Potential Match' && match.matchPercentage >= 65)) {
      const created = await createNotification({
        userId: profile.userId,
        type: 'new_matching_scholarship',
        title: `New ${match.matchPercentage}% Match: ${opportunity.title}`,
        message: `${opportunity.provider} (${opportunity.type}) matches your student profile.`,
        link: `/opportunities/${opportunity._id}`,
        relatedOpportunityId: opportunity._id,
        dedupeKey: `match_opp:${opportunity._id}`,
      });
      if (created) sent += 1;
    }
  }

  return { sent };
}

async function notifyAdminsForReview({ title, message, link = '/admin/opportunities' }) {
  const admins = await User.find({ role: 'admin', status: 'active' }).select('_id').lean();
  let sent = 0;
  for (const admin of admins) {
    const created = await createNotification({
      userId: admin._id,
      type: 'system_admin',
      title,
      message,
      link,
    });
    if (created) sent += 1;
  }
  return { sent };
}

async function notifyUpcomingDeadlines(daysAhead = 7) {
  const now = new Date();
  const windowEnd = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);

  const opportunities = await Opportunity.find({
    verificationStatus: 'Verified',
    deadline: { $gte: now, $lte: windowEnd },
  })
    .select('_id title provider deadline')
    .lean();

  if (opportunities.length === 0) return { sent: 0 };

  const oppMap = new Map(opportunities.map((o) => [String(o._id), o]));
  const oppIds = opportunities.map((o) => o._id);

  const [savedRows, appRows] = await Promise.all([
    SavedOpportunity.find({ opportunityId: { $in: oppIds } }).lean(),
    Application.find({
      opportunityId: { $in: oppIds },
      status: { $in: ['Interested', 'Planning to Apply'] },
    }).lean(),
  ]);

  const targets = new Map();
  for (const row of savedRows) {
    targets.set(`${row.userId}_${row.opportunityId}`, {
      userId: row.userId,
      opportunityId: row.opportunityId,
      kind: 'upcoming_deadline',
    });
  }
  for (const row of appRows) {
    targets.set(`${row.userId}_${row.opportunityId}`, {
      userId: row.userId,
      opportunityId: row.opportunityId,
      kind: 'application_reminder',
    });
  }

  let sent = 0;
  for (const target of targets.values()) {
    const opp = oppMap.get(String(target.opportunityId));
    if (!opp) continue;
    const deadlineDate = new Date(opp.deadline).toISOString().slice(0, 10);
    const created = await createNotification({
      userId: target.userId,
      type: target.kind,
      title: `Upcoming Deadline: ${opp.title}`,
      message: `Deadline is on ${new Date(opp.deadline).toLocaleDateString('en-IN')} (${opp.provider}).`,
      link: `/opportunities/${opp._id}`,
      relatedOpportunityId: opp._id,
      dedupeKey: `deadline:${opp._id}:${deadlineDate}`,
    });
    if (created) sent += 1;
  }

  return { sent };
}

async function notifyIncompleteProfiles() {
  const profiles = await StudentProfile.find({ completionPercentage: { $lt: 50 } }).lean();
  const weekKey = new Date().toISOString().slice(0, 7);
  let sent = 0;

  for (const profile of profiles) {
    const created = await createNotification({
      userId: profile.userId,
      type: 'profile_completion_reminder',
      title: 'Complete your ScholarHub profile',
      message: `Your profile is ${profile.completionPercentage}% complete. Complete it to unlock accurate eligibility matching.`,
      link: '/profile',
      dedupeKey: `profile_rem:${weekKey}`,
    });
    if (created) sent += 1;
  }

  return { sent };
}

module.exports = {
  createNotification,
  notifyMatchingStudentsForOpportunity,
  notifyAdminsForReview,
  notifyUpcomingDeadlines,
  notifyIncompleteProfiles,
};
