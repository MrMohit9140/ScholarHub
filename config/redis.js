const { createClient } = require('redis');

let pubClient = null;
let subClient = null;
let stateClient = null;

async function createRedisClients() {
  const redisUrl = (process.env.REDIS_URL || '').trim();
  if (!redisUrl) {
    return { enabled: false, pubClient: null, subClient: null, stateClient: null };
  }

  const clientOptions = {
    url: redisUrl,
    socket: {
      reconnectStrategy(retries) {
        if (retries > 10) {
          return new Error('Redis reconnection limit reached');
        }
        return Math.min(retries * 200, 3000);
      },
    },
  };

  pubClient = createClient(clientOptions);
  subClient = pubClient.duplicate();
  stateClient = pubClient.duplicate();

  const attachErrorHandler = (name, client) => {
    client.on('error', (err) => {
      console.error(`[Redis:${name}] error:`, err.message);
    });
  };

  attachErrorHandler('pub', pubClient);
  attachErrorHandler('sub', subClient);
  attachErrorHandler('state', stateClient);

  await Promise.all([pubClient.connect(), subClient.connect(), stateClient.connect()]);

  return {
    enabled: true,
    pubClient,
    subClient,
    stateClient,
  };
}

async function closeRedisClients() {
  const clients = [pubClient, subClient, stateClient].filter(Boolean);
  await Promise.allSettled(
    clients.map((client) => (client.isOpen ? client.quit() : Promise.resolve()))
  );
  pubClient = null;
  subClient = null;
  stateClient = null;
}

function getRedisStateClient() {
  return stateClient && stateClient.isOpen ? stateClient : null;
}

module.exports = {
  createRedisClients,
  closeRedisClients,
  getRedisStateClient,
};
