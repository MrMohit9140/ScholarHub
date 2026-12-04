const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const mongoose = require('mongoose');

const { connectDB, disconnectDB } = require('../config/db');
const Opportunity = require('../models/Opportunity');
const OpportunitySource = require('../models/OpportunitySource');
const User = require('../models/User');
const { evaluateMatch } = require('../services/matchingService');
const {
  discoverFromSource,
  markExpiredOpportunities,
  runAllActiveSources,
} = require('../services/opportunityDiscoveryService');

const TEST_MONGO_URI =
  process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/scholarhub_test_matching';

describe('Matching Engine & Dynamic Opportunity Discovery', () => {
  let mockServer;
  let mockBaseUrl;
  let mockJsonItems = [];
  let failMockEndpoint = false;

  before(async () => {
    await connectDB(TEST_MONGO_URI);

    mockServer = http.createServer((req, res) => {
      if (failMockEndpoint || req.url === '/fail') {
        res.statusCode = 500;
        res.end('Internal Source Error');
        return;
      }
      if (req.url === '/feed.json') {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ items: mockJsonItems }));
        return;
      }
      if (req.url === '/feed.rss') {
        res.setHeader('Content-Type', 'application/rss+xml');
        const futureDate = new Date(Date.now() + 20 * 86400000).toUTCString();
        res.end(`<?xml version="1.0" encoding="UTF-8"?>
          <rss version="2.0">
            <channel>
              <title>University Grants RSS</title>
              <item>
                <title>University STEM Excellence Grant</title>
                <link>https://university.example.edu/stem-grant</link>
                <guid>stem-grant-2026</guid>
                <description>Merit grant for undergraduate STEM students.</description>
                <pubDate>${futureDate}</pubDate>
              </item>
            </channel>
          </rss>`);
        return;
      }
      res.statusCode = 404;
      res.end('Not found');
    });

    await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
    const addr = mockServer.address();
    mockBaseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await disconnectDB();
    await new Promise((resolve) => mockServer.close(resolve));
  });

  beforeEach(async () => {
    await Promise.all([
      Opportunity.deleteMany({}),
      OpportunitySource.deleteMany({}),
      User.deleteMany({}),
    ]);
    failMockEndpoint = false;
  });

  it('classifies Eligible, Potential Match, Not Eligible, and Needs Profile Information accurately', () => {
    const opp = {
      eligibility: {
        educationLevels: ['Undergraduate'],
        courses: ['B.Tech', 'Computer Science'],
        states: ['Uttar Pradesh'],
        categories: ['OBC', 'General'],
        minPercentage: 75,
        maxFamilyIncome: 300000,
      },
    };

    const fullEligible = evaluateMatch(
      {
        personal: { state: 'Uttar Pradesh', category: 'OBC' },
        academic: { educationLevel: 'Undergraduate', degreeCourse: 'B.Tech', percentage: 84 },
        financial: { annualFamilyIncome: 200000 },
      },
      opp
    );
    assert.equal(fullEligible.status, 'Eligible');
    assert.equal(fullEligible.matchPercentage, 100);

    const notEligibleIncome = evaluateMatch(
      {
        personal: { state: 'Uttar Pradesh', category: 'General' },
        academic: { educationLevel: 'Undergraduate', degreeCourse: 'B.Tech', percentage: 85 },
        financial: { annualFamilyIncome: 900000 },
      },
      opp
    );
    assert.equal(notEligibleIncome.status, 'Not Eligible');
    assert.ok(notEligibleIncome.failedReasons.length > 0);

    const missingProfile = evaluateMatch(
      {
        personal: {},
        academic: {},
        financial: {},
      },
      opp
    );
    assert.equal(missingProfile.status, 'Needs Profile Information');
    assert.ok(missingProfile.missingInfo.length >= 4);

    const potentialMatch = evaluateMatch(
      {
        personal: { state: 'Uttar Pradesh', category: 'General' },
        academic: { educationLevel: 'Undergraduate', degreeCourse: 'B.Sc.', percentage: 80 },
        financial: { annualFamilyIncome: 200000 },
      },
      opp
    );
    assert.equal(potentialMatch.status, 'Not Eligible'); // fails course target; test partial missing for Potential Match
    const partialMissing = evaluateMatch(
      {
        personal: { state: 'Uttar Pradesh', category: 'General' },
        academic: { educationLevel: 'Undergraduate', degreeCourse: 'B.Tech', percentage: 82 },
        financial: {},
      },
      opp
    );
    assert.equal(partialMissing.status, 'Potential Match');
    assert.ok(partialMissing.missingInfo.includes('Annual Family Income'));
  });

  it('reports inactive live discovery when no active external sources exist', async () => {
    const res = await runAllActiveSources();
    assert.equal(res.liveDiscoveryActive, false);
    assert.equal(res.configuredSources, 0);
  });

  it('imports JSON & RSS opportunities as Discovered, prevents duplicates, updates changes, handles failures, and expires past deadlines', async () => {
    const futureDeadline = new Date(Date.now() + 15 * 86400000).toISOString();
    mockJsonItems = [
      {
        id: 'ext-1',
        title: 'National Tech Scholarship',
        provider: 'Tech Foundation',
        description: 'Support for engineering students.',
        officialApplyUrl: 'https://techfoundation.example.org/apply',
        deadline: futureDeadline,
      },
    ];

    const jsonSource = await OpportunitySource.create({
      name: 'Mock Tech JSON API',
      adapterType: 'json_api',
      sourceUrl: `${mockBaseUrl}/feed.json`,
      defaultType: 'Scholarship',
    });

    const firstRun = await discoverFromSource(jsonSource);
    assert.equal(firstRun.status, 'success');
    assert.equal(firstRun.imported, 1);

    const importedOpp = await Opportunity.findOne({ title: 'National Tech Scholarship' });
    assert.equal(importedOpp.verificationStatus, 'Discovered');

    // Second run with unchanged item must skip duplicate
    const secondRun = await discoverFromSource(jsonSource._id);
    assert.equal(secondRun.imported, 0);
    assert.equal(secondRun.skippedDuplicates, 1);

    // Update item description and re-sync -> should update existing record
    mockJsonItems[0].description = 'Updated support guidelines for engineering undergraduates.';
    const thirdRun = await discoverFromSource(jsonSource._id);
    assert.equal(thirdRun.updated, 1);

    // RSS adapter test
    const rssSource = await OpportunitySource.create({
      name: 'Mock University RSS',
      adapterType: 'rss',
      sourceUrl: `${mockBaseUrl}/feed.rss`,
      defaultType: 'Scholarship',
    });
    const rssRun = await discoverFromSource(rssSource);
    assert.equal(rssRun.status, 'success');
    assert.equal(rssRun.imported, 1);

    // Failure reporting test
    const failingSource = await OpportunitySource.create({
      name: 'Broken Portal',
      adapterType: 'json_api',
      sourceUrl: `${mockBaseUrl}/fail`,
    });
    const failRun = await discoverFromSource(failingSource);
    assert.equal(failRun.status, 'failed');
    const updatedFailSource = await OpportunitySource.findById(failingSource._id);
    assert.equal(updatedFailSource.lastStatus, 'failed');
    assert.ok(updatedFailSource.lastError.includes('500'));

    // Expiry cleanup test
    importedOpp.deadline = new Date(Date.now() - 86400000);
    importedOpp.verificationStatus = 'Verified';
    await importedOpp.save();

    const expiryRes = await markExpiredOpportunities();
    assert.equal(expiryRes.expiredCount, 1);
    const expiredOpp = await Opportunity.findById(importedOpp._id);
    assert.equal(expiredOpp.verificationStatus, 'Expired');
  });
});
