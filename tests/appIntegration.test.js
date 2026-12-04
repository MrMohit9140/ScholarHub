const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const { connectDB, disconnectDB } = require('../config/db');
const { createSessionMiddleware } = require('../config/session');
const { createApp } = require('../scholarHub');

const User = require('../models/User');
const StudentProfile = require('../models/StudentProfile');
const Opportunity = require('../models/Opportunity');
const SavedOpportunity = require('../models/SavedOpportunity');
const Application = require('../models/Application');
const Notification = require('../models/Notification');

const TEST_MONGO_URI =
  process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/scholarhub_test_app';

function extractCsrf(html) {
  const match = html.match(/name="_csrf"\s+value="([a-f0-9]+)"/i);
  return match ? match[1] : '';
}

describe('ScholarHub Full HTTP Integration Tests', () => {
  let app;

  before(async () => {
    await connectDB(TEST_MONGO_URI);
    const sessionMiddleware = createSessionMiddleware({
      clientPromise: Promise.resolve(mongoose.connection.getClient()),
    });
    ({ app } = createApp({ sessionMiddleware }));
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await disconnectDB();
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      StudentProfile.deleteMany({}),
      Opportunity.deleteMany({}),
      SavedOpportunity.deleteMany({}),
      Application.deleteMany({}),
      Notification.deleteMany({}),
    ]);
  });

  it('registers, logs in, protects routes, prevents duplicates, and logs out securely', async () => {
    // Protected route redirects unauthenticated users
    const unauthDash = await request(app).get('/dashboard');
    assert.equal(unauthDash.status, 302);
    assert.ok(unauthDash.headers.location.startsWith('/login'));

    const agent = request.agent(app);
    const regGet = await agent.get('/register');
    assert.equal(regGet.status, 200);
    const csrf1 = extractCsrf(regGet.text);
    assert.ok(csrf1.length > 10);

    const regPost = await agent.post('/register').type('form').send({
      _csrf: csrf1,
      fullName: 'Aarav Sharma',
      username: 'aarav_s',
      email: 'aarav@example.edu',
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    assert.equal(regPost.status, 302);
    assert.equal(regPost.headers.location, '/dashboard');

    // Duplicate registration must fail with 409
    const agent2 = request.agent(app);
    const regGet2 = await agent2.get('/register');
    const csrf2 = extractCsrf(regGet2.text);
    const dupPost = await agent2.post('/register').type('form').send({
      _csrf: csrf2,
      fullName: 'Duplicate User',
      username: 'aarav_s',
      email: 'aarav@example.edu',
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    assert.equal(dupPost.status, 409);

    // Logout
    const dashRes = await agent.get('/dashboard');
    assert.equal(dashRes.status, 200);
    assert.ok(dashRes.text.includes('Aarav Sharma'));
    const logoutCsrf = extractCsrf(dashRes.text);
    const logoutRes = await agent.post('/logout').type('form').send({ _csrf: logoutCsrf });
    assert.equal(logoutRes.status, 302);

    // After logout, /dashboard redirects
    const afterLogout = await agent.get('/dashboard');
    assert.equal(afterLogout.status, 302);

    // Invalid login fails
    const loginGet = await agent.get('/login');
    const loginCsrf = extractCsrf(loginGet.text);
    const badLogin = await agent.post('/login').type('form').send({
      _csrf: loginCsrf,
      identifier: 'aarav_s',
      password: 'WrongPassword1',
    });
    assert.equal(badLogin.status, 401);

    // Valid login with username succeeds
    const goodLogin = await agent.post('/login').type('form').send({
      _csrf: loginCsrf,
      identifier: 'aarav_s',
      password: 'Password123',
    });
    assert.equal(goodLogin.status, 302);
    assert.equal(goodLogin.headers.location, '/dashboard');
  });

  it('creates/edits profile, enforces community privacy, and executes search, save, and application tracker', async () => {
    const opp = await Opportunity.create({
      title: 'STEM Merit Grant',
      provider: 'Science Council',
      type: 'Scholarship',
      category: 'STEM',
      description: 'Merit scholarship for B.Tech students across India.',
      officialApplyUrl: 'https://science.example.org/apply',
      verificationStatus: 'Verified',
      verifiedAt: new Date(),
      deadline: new Date(Date.now() + 10 * 86400000),
      eligibility: {
        educationLevels: ['Undergraduate'],
        courses: ['B.Tech'],
        states: ['All India'],
        categories: ['All'],
        minPercentage: 70,
        maxFamilyIncome: 500000,
      },
    });

    const agent = request.agent(app);
    const regGet = await agent.get('/register');
    await agent.post('/register').type('form').send({
      _csrf: extractCsrf(regGet.text),
      fullName: 'Priya Verma',
      username: 'priya_v',
      email: 'priya@example.edu',
      password: 'Password123',
      confirmPassword: 'Password123',
    });

    const profGet = await agent.get('/profile');
    assert.equal(profGet.status, 200);
    const profCsrf = extractCsrf(profGet.text);

    const profPost = await agent.post('/profile').type('form').send({
      _csrf: profCsrf,
      fullName: 'Priya Verma',
      dateOfBirth: '2004-05-15',
      gender: 'Female',
      state: 'Delhi',
      city: 'New Delhi',
      category: 'General',
      educationLevel: 'Undergraduate',
      degreeCourse: 'B.Tech',
      branchStream: 'Computer Science',
      collegeInstitution: 'DTU',
      passingYear: '2027',
      percentage: '88',
      annualFamilyIncome: '250000',
      interests: ['Scholarships', 'Hackathons'],
      isPublic: 'on',
      showOnlineStatus: 'on',
    });
    assert.equal(profPost.status, 302);

    // Community must display public profile WITHOUT exposing email, DOB, or family income
    const commRes = await request(app).get('/community/priya_v');
    assert.equal(commRes.status, 200);
    assert.ok(commRes.text.includes('Priya Verma'));
    assert.ok(!commRes.text.includes('priya@example.edu'));
    assert.ok(!commRes.text.includes('250000'));
    assert.ok(!commRes.text.includes('2004-05-15'));

    // Search & filter
    const searchRes = await agent.get('/opportunities?q=STEM&type=Scholarship');
    assert.equal(searchRes.status, 200);
    assert.ok(searchRes.text.includes('STEM Merit Grant'));
    assert.ok(searchRes.text.includes('100% Match'));

    // Save opportunity (and prevent duplicates)
    const oppPage = await agent.get(`/opportunities/${opp._id}`);
    const saveCsrf = extractCsrf(oppPage.text);
    await agent.post('/saved').type('form').send({ _csrf: saveCsrf, opportunityId: String(opp._id) });
    await agent.post('/saved').type('form').send({ _csrf: saveCsrf, opportunityId: String(opp._id) });
    const savedCount = await SavedOpportunity.countDocuments({ opportunityId: opp._id });
    assert.equal(savedCount, 1);

    // Application tracker
    await agent.post('/applications').type('form').send({
      _csrf: saveCsrf,
      opportunityId: String(opp._id),
      status: 'Applied',
      notes: 'Submitted documents on official portal',
    });
    const trackerRes = await agent.get('/applications');
    assert.equal(trackerRes.status, 200);
    assert.ok(trackerRes.text.includes('Submitted documents on official portal'));
  });

  it('enforces admin authorization and verifies opportunities + health check', async () => {
    const studentAgent = request.agent(app);
    const regGet = await studentAgent.get('/register');
    await studentAgent.post('/register').type('form').send({
      _csrf: extractCsrf(regGet.text),
      fullName: 'Regular Student',
      username: 'reg_student',
      email: 'student@example.edu',
      password: 'Password123',
      confirmPassword: 'Password123',
    });

    // Student cannot access /admin
    const forbiddenAdmin = await studentAgent.get('/admin');
    assert.equal(forbiddenAdmin.status, 403);

    // Create admin user and test admin verification workflow
    const passwordHash = await User.hashPassword('AdminPass123');
    await User.create({
      fullName: 'Mohit Kashyap',
      username: 'mohit_admin',
      email: 'admin@scholarhub.local',
      passwordHash,
      role: 'admin',
    });

    const pendingOpp = await Opportunity.create({
      title: 'Discovered Fellowship',
      provider: 'Research Institute',
      type: 'Fellowship',
      description: 'Research fellowship pending verification.',
      officialApplyUrl: 'https://research.example.org',
      verificationStatus: 'Discovered',
    });

    const adminAgent = request.agent(app);
    const loginGet = await adminAgent.get('/login');
    await adminAgent.post('/login').type('form').send({
      _csrf: extractCsrf(loginGet.text),
      identifier: 'mohit_admin',
      password: 'AdminPass123',
    });

    const adminDash = await adminAgent.get('/admin');
    assert.equal(adminDash.status, 200);
    const adminCsrf = extractCsrf(adminDash.text);

    const verifyRes = await adminAgent
      .post(`/admin/opportunities/${pendingOpp._id}/verify`)
      .type('form')
      .send({ _csrf: adminCsrf });
    assert.equal(verifyRes.status, 302);

    const verifiedOpp = await Opportunity.findById(pendingOpp._id);
    assert.equal(verifiedOpp.verificationStatus, 'Verified');

    // Health check endpoint
    const healthRes = await request(app).get('/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.body.status, 'ok');
    assert.equal(healthRes.body.owner, 'Mohit Kashyap');
  });
});
