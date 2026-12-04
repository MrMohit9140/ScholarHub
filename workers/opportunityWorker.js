require('dotenv').config();
const cron = require('node-cron');
const { connectDB, disconnectDB } = require('../config/db');
const Opportunity = require('../models/Opportunity');
const {
  runAllActiveSources,
  markExpiredOpportunities,
  detectDuplicateOpportunities,
} = require('../services/opportunityDiscoveryService');
const {
  notifyUpcomingDeadlines,
  notifyIncompleteProfiles,
  notifyMatchingStudentsForOpportunity,
} = require('../services/notificationService');

async function runDiscoveryCycle() {
  console.log('[Worker] Starting scheduled opportunity discovery & update cycle...');
  const summary = await runAllActiveSources();
  console.log('[Worker] Discovery cycle summary:', JSON.stringify(summary));
  return summary;
}

async function runDeadlineAndExpiryCycle() {
  console.log('[Worker] Checking expired opportunities and upcoming deadlines...');
  const expiry = await markExpiredOpportunities();
  const deadlines = await notifyUpcomingDeadlines(7);
  console.log('[Worker] Expiry & deadline summary:', { ...expiry, ...deadlines });
  return { ...expiry, ...deadlines };
}

async function runMatchingAndHygieneCycle() {
  console.log('[Worker] Running duplicate detection & matching recommendations...');
  const duplicates = await detectDuplicateOpportunities();
  const since = new Date(Date.now() - 12 * 60 * 60 * 1000);
  const recentlyVerified = await Opportunity.find({
    verificationStatus: 'Verified',
    verifiedAt: { $gte: since },
  }).lean();

  let matchedNotifications = 0;
  for (const opp of recentlyVerified) {
    const res = await notifyMatchingStudentsForOpportunity(opp);
    matchedNotifications += res.sent;
  }

  console.log('[Worker] Hygiene & matching summary:', {
    duplicateGroups: duplicates.length,
    recentlyVerifiedCount: recentlyVerified.length,
    matchedNotifications,
  });

  return { duplicateGroups: duplicates.length, matchedNotifications };
}

function startScheduledJobs() {
  const discoveryCron = process.env.DISCOVERY_INTERVAL_CRON || '0 */6 * * *';
  const deadlineCron = process.env.DEADLINE_CHECK_CRON || '0 8 * * *';

  const jobs = [
    cron.schedule(discoveryCron, () => {
      runDiscoveryCycle().catch((err) => console.error('[Worker:discovery]', err));
    }),
    cron.schedule(deadlineCron, () => {
      runDeadlineAndExpiryCycle().catch((err) => console.error('[Worker:deadlines]', err));
    }),
    cron.schedule('30 */6 * * *', () => {
      runMatchingAndHygieneCycle().catch((err) => console.error('[Worker:matching]', err));
    }),
    cron.schedule('0 3 * * 0', () => {
      notifyIncompleteProfiles().catch((err) => console.error('[Worker:profiles]', err));
    }),
  ];

  console.log(`[Worker] Scheduled ${jobs.length} cron jobs.`);
  return jobs;
}

if (require.main === module) {
  (async () => {
    try {
      await connectDB();
      console.log('[Worker] Connected to MongoDB.');
      await runDeadlineAndExpiryCycle();
      await runDiscoveryCycle();
      const jobs = startScheduledJobs();

      const shutdown = async () => {
        console.log('[Worker] Shutting down...');
        jobs.forEach((job) => job.stop());
        await disconnectDB();
        process.exit(0);
      };

      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    } catch (err) {
      console.error('[Worker] Fatal startup error:', err);
      process.exit(1);
    }
  })();
}

module.exports = {
  runDiscoveryCycle,
  runDeadlineAndExpiryCycle,
  runMatchingAndHygieneCycle,
  startScheduledJobs,
};
