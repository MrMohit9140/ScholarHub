const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { io: Client } = require('socket.io-client');
const mongoose = require('mongoose');

const { connectDB, disconnectDB } = require('../config/db');
const { createServerInstance } = require('../scholarHub');
const User = require('../models/User');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');

const TEST_MONGO_URI =
  process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/scholarhub_test_chat';

function extractCsrf(html) {
  const match = html.match(/name="_csrf"\s+value="([a-f0-9]+)"/i);
  return match ? match[1] : '';
}

async function registerAndGetCookie(baseUrl, { fullName, username, email }) {
  const agent = request.agent(baseUrl);
  const regGet = await agent.get('/register');
  const csrf = extractCsrf(regGet.text);
  const res = await agent.post('/register').type('form').send({
    _csrf: csrf,
    fullName,
    username,
    email,
    password: 'Password123',
    confirmPassword: 'Password123',
  });
  assert.equal(res.status, 302);

  const chatPage = await agent.get('/chat');
  const cookies = chatPage.headers['set-cookie'] || [];
  const rawCookie = regGet.headers['set-cookie']?.find((c) => c.startsWith('scholarhub.sid='));
  // Extract cookie from agent jar via request hook or response headers
  const meRes = await agent.get('/chat');
  const postLoginCookies = res.headers['set-cookie'] || [];
  const sidCookie = (postLoginCookies.find((c) => c.startsWith('scholarhub.sid=')) || rawCookie || '').split(';')[0];
  return { agent, cookie: sidCookie, csrf: extractCsrf(meRes.text) };
}

describe('Real-Time Multi-User Socket.IO Chat Tests', () => {
  let srv;
  let baseUrl;

  before(async () => {
    process.env.MONGO_URI = TEST_MONGO_URI;
    srv = await createServerInstance({ port: 0 });
    const addr = srv.server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await srv.close();
    await disconnectDB();
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Conversation.deleteMany({}),
      Message.deleteMany({}),
    ]);
  });

  it('rejects unauthenticated socket connections', async () => {
    await assert.rejects(
      () =>
        new Promise((resolve, reject) => {
          const s = Client(baseUrl, { transports: ['websocket'] });
          s.on('connect', () => {
            s.disconnect();
            resolve();
          });
          s.on('connect_error', (err) => {
            s.disconnect();
            reject(err);
          });
        }),
      /Unauthorized/
    );
  });

  it('delivers private and group messages in real time, persists to MongoDB, updates unread counts, and blocks unauthorized access', async () => {
    const u1 = await registerAndGetCookie(baseUrl, {
      fullName: 'Alice Student',
      username: 'alice_1',
      email: 'alice@example.edu',
    });
    const u2 = await registerAndGetCookie(baseUrl, {
      fullName: 'Bob Student',
      username: 'bob_2',
      email: 'bob@example.edu',
    });
    const u3 = await registerAndGetCookie(baseUrl, {
      fullName: 'Charlie Outsider',
      username: 'charlie_3',
      email: 'charlie@example.edu',
    });

    const bobDoc = await User.findOne({ username: 'bob_2' }).lean();

    // Alice starts private conversation with Bob
    const privRes = await u1.agent
      .post('/chat/private')
      .set('X-CSRF-Token', u1.csrf)
      .set('Accept', 'application/json')
      .send({ targetUserId: String(bobDoc._id) });
    assert.equal(privRes.status, 200);
    const convId = privRes.body.conversation._id;

    // Connect sockets using authenticated session cookies
    const socket1 = Client(baseUrl, {
      extraHeaders: { Cookie: u1.cookie },
      transports: ['websocket'],
    });
    const socket2 = Client(baseUrl, {
      extraHeaders: { Cookie: u2.cookie },
      transports: ['websocket'],
    });
    const socket3 = Client(baseUrl, {
      extraHeaders: { Cookie: u3.cookie },
      transports: ['websocket'],
    });

    await Promise.all([
      new Promise((r) => socket1.on('connect', r)),
      new Promise((r) => socket2.on('connect', r)),
      new Promise((r) => socket3.on('connect', r)),
    ]);

    // Charlie (unauthorized outsider) cannot join or send to Alice<->Bob conversation
    const unauthorizedJoin = await new Promise((resolve) => {
      socket3.emit('chat:join', { conversationId: convId }, resolve);
    });
    assert.equal(unauthorizedJoin.ok, false);

    // Join room for Alice and Bob
    await new Promise((resolve) => socket1.emit('chat:join', { conversationId: convId }, resolve));
    await new Promise((resolve) => socket2.emit('chat:join', { conversationId: convId }, resolve));

    // Real-time delivery from Alice to Bob
    const receivedPromise = new Promise((resolve) => {
      socket2.once('chat:message', resolve);
    });

    const sendAck = await new Promise((resolve) => {
      socket1.emit(
        'chat:message',
        { conversationId: convId, messageText: 'Hello Bob, preparing for GATE?' },
        resolve
      );
    });
    assert.equal(sendAck.ok, true);

    const received = await receivedPromise;
    assert.equal(received.messageText, 'Hello Bob, preparing for GATE?');
    assert.equal(received.senderId.username, 'alice_1');

    // Verify persistence in MongoDB & unread count increment for Bob
    const persistedConv = await Conversation.findById(convId);
    assert.equal(persistedConv.unreadCounts.get(String(bobDoc._id)), 1);

    const persistedMessages = await Message.find({ conversationId: convId }).lean();
    assert.equal(persistedMessages.length, 1);

    // Mark read by Bob -> resets unread count to 0
    await new Promise((resolve) => socket2.emit('chat:read', { conversationId: convId }, resolve));
    const updatedConv = await Conversation.findById(convId);
    assert.equal(updatedConv.unreadCounts.get(String(bobDoc._id)), 0);

    // Group creation and real-time messaging
    const grpRes = await u1.agent
      .post('/chat/groups')
      .set('X-CSRF-Token', u1.csrf)
      .set('Accept', 'application/json')
      .send({
        groupName: 'Scholarship Study Group',
        memberIds: [String(bobDoc._id)],
      });
    assert.equal(grpRes.status, 201);
    const groupId = grpRes.body.conversation._id;

    await new Promise((resolve) => socket1.emit('chat:join', { conversationId: groupId }, resolve));
    await new Promise((resolve) => socket2.emit('chat:join', { conversationId: groupId }, resolve));

    const grpMsgPromise = new Promise((resolve) => {
      socket1.once('chat:message', resolve);
    });
    const grpAck = await new Promise((resolve) => {
      socket2.emit(
        'chat:message',
        { conversationId: groupId, messageText: 'Sharing AICTE deadline notes!' },
        resolve
      );
    });
    assert.equal(grpAck.ok, true);
    const grpMsg = await grpMsgPromise;
    assert.equal(grpMsg.messageText, 'Sharing AICTE deadline notes!');

    socket1.disconnect();
    socket2.disconnect();
    socket3.disconnect();
  });
});
