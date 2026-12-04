const User = require('../models/User');
const { getRedisStateClient } = require('../config/redis');

const localSocketCounts = new Map();

async function markUserOnline(userId, socketId) {
  const uid = String(userId);
  const count = (localSocketCounts.get(uid) || 0) + 1;
  localSocketCounts.set(uid, count);

  const redisClient = getRedisStateClient();
  if (redisClient) {
    try {
      await redisClient.sAdd(`scholarhub:user_sockets:${uid}`, socketId);
      await redisClient.sAdd('scholarhub:online_users', uid);
    } catch (err) {
      console.error('[Presence:Redis] markUserOnline error:', err.message);
    }
  }

  if (count === 1) {
    await User.findByIdAndUpdate(uid, {
      isOnline: true,
      lastActiveAt: new Date(),
    }).catch(() => {});
  }

  return count;
}

async function markUserOffline(userId, socketId) {
  const uid = String(userId);
  const nextCount = Math.max(0, (localSocketCounts.get(uid) || 1) - 1);
  if (nextCount === 0) {
    localSocketCounts.delete(uid);
  } else {
    localSocketCounts.set(uid, nextCount);
  }

  let stillOnlineElsewhere = nextCount > 0;
  const redisClient = getRedisStateClient();
  if (redisClient) {
    try {
      await redisClient.sRem(`scholarhub:user_sockets:${uid}`, socketId);
      const remaining = await redisClient.sCard(`scholarhub:user_sockets:${uid}`);
      if (remaining > 0) {
        stillOnlineElsewhere = true;
      } else {
        await redisClient.sRem('scholarhub:online_users', uid);
        stillOnlineElsewhere = false;
      }
    } catch (err) {
      console.error('[Presence:Redis] markUserOffline error:', err.message);
    }
  }

  const now = new Date();
  if (!stillOnlineElsewhere) {
    await User.findByIdAndUpdate(uid, {
      isOnline: false,
      lastActiveAt: now,
    }).catch(() => {});
  }

  return { isOnline: stillOnlineElsewhere, lastActiveAt: now };
}

function registerPresenceHandlers(io, socket) {
  const user = socket.user;
  const uid = String(user._id);

  markUserOnline(uid, socket.id).then(() => {
    if (user.privacySettings?.showOnlineStatus !== false) {
      socket.broadcast.emit('presence:update', {
        userId: uid,
        isOnline: true,
        lastActiveAt: new Date(),
      });
    }
  });

  socket.on('disconnect', async () => {
    const result = await markUserOffline(uid, socket.id);
    if (!result.isOnline && user.privacySettings?.showOnlineStatus !== false) {
      socket.broadcast.emit('presence:update', {
        userId: uid,
        isOnline: false,
        lastActiveAt: user.privacySettings?.showLastActive !== false ? result.lastActiveAt : null,
      });
    }
  });
}

module.exports = {
  registerPresenceHandlers,
};
