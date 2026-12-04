require('dotenv').config();
const http = require('http');
const path = require('path');
const express = require('express');
const engine = require('ejs-mate');
const helmet = require('helmet');
const compression = require('compression');
const methodOverride = require('method-override');
const flash = require('connect-flash');
const mongoose = require('mongoose');
const { Server } = require('socket.io');
const { createAdapter } = require('@socket.io/redis-adapter');

const { connectDB, disconnectDB } = require('./config/db');
const { createRedisClients, closeRedisClients } = require('./config/redis');
const { createSessionMiddleware } = require('./config/session');

const { attachCurrentUser } = require('./middleware/auth');
const { ensureCsrfToken, verifyCsrf } = require('./middleware/csrf');
const { notFoundHandler, globalErrorHandler } = require('./middleware/errorHandler');

const homeRoutes = require('./routes/home');
const authRoutes = require('./routes/auth');
const studentRoutes = require('./routes/student');
const opportunitiesRoutes = require('./routes/opportunities');
const savedRoutes = require('./routes/saved');
const applicationsRoutes = require('./routes/applications');
const communityRoutes = require('./routes/community');
const chatRoutes = require('./routes/chat');
const notificationsRoutes = require('./routes/notifications');
const adminRoutes = require('./routes/admin');

const { attachSocketServer } = require('./sockets/chatSocket');
const { startScheduledJobs } = require('./workers/opportunityWorker');

function createApp({ sessionMiddleware } = {}) {
  const app = express();

  if (process.env.TRUST_PROXY === 'true' || process.env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
  }

  app.engine('ejs', engine);
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'https:'],
          connectSrc: ["'self'", 'ws:', 'wss:'],
          fontSrc: ["'self'", 'data:'],
          objectSrc: ["'none'"],
          frameAncestors: ["'self'"],
        },
      },
    })
  );

  app.use(compression());
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(express.json({ limit: '1mb' }));
  app.use(methodOverride('_method'));
  app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1d' }));

  const activeSessionMiddleware =
    sessionMiddleware ||
    createSessionMiddleware({
      clientPromise: Promise.resolve(mongoose.connection.getClient()),
    });

  app.use(activeSessionMiddleware);
  app.use(flash());

  app.use((req, res, next) => {
    res.locals.successMessages = req.flash('success');
    res.locals.errorMessages = req.flash('error');
    res.locals.infoMessages = req.flash('info');
    res.locals.appName = 'ScholarHub';
    res.locals.appOwner = 'Mohit Kashyap';
    res.locals.repoUrl = 'https://github.com/MrMohit9140/ScholarHub';
    next();
  });

  app.use(ensureCsrfToken);
  app.use(verifyCsrf);
  app.use(attachCurrentUser);

  app.use('/', homeRoutes);
  app.use('/', authRoutes);
  app.use('/', studentRoutes);
  app.use('/opportunities', opportunitiesRoutes);
  app.use('/saved', savedRoutes);
  app.use('/applications', applicationsRoutes);
  app.use('/community', communityRoutes);
  app.use('/chat', chatRoutes);
  app.use('/notifications', notificationsRoutes);
  app.use('/admin', adminRoutes);

  app.use(notFoundHandler);
  app.use(globalErrorHandler);

  return { app, sessionMiddleware: activeSessionMiddleware };
}

async function createServerInstance({ port, enableWorker = false } = {}) {
  await connectDB();
  const clientPromise = Promise.resolve(mongoose.connection.getClient());
  const sessionMiddleware = createSessionMiddleware({ clientPromise });
  const { app } = createApp({ sessionMiddleware });

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: {
      origin: process.env.APP_URL || true,
      credentials: true,
    },
    pingTimeout: 20000,
    pingInterval: 25000,
  });

  const redisInfo = await createRedisClients().catch((err) => {
    console.warn('[Redis] Connection failed, falling back to in-memory Socket.IO adapter:', err.message);
    return { enabled: false };
  });

  if (redisInfo.enabled && redisInfo.pubClient && redisInfo.subClient) {
    io.adapter(createAdapter(redisInfo.pubClient, redisInfo.subClient));
    console.log('[Socket.IO] Redis adapter enabled for multi-instance scaling.');
  } else {
    console.log('[Socket.IO] Running with single-instance in-memory adapter.');
  }

  attachSocketServer(io, sessionMiddleware);

  let cronJobs = [];
  if (enableWorker || process.env.ENABLE_INLINE_CRON === 'true') {
    cronJobs = startScheduledJobs();
  }

  const listenPort = port !== undefined ? port : Number(process.env.PORT) || 3000;
  await new Promise((resolve) => server.listen(listenPort, resolve));

  return {
    app,
    server,
    io,
    redisEnabled: Boolean(redisInfo.enabled),
    async close() {
      cronJobs.forEach((j) => j.stop());
      await new Promise((resolve) => io.close(resolve));
      await new Promise((resolve) => server.close(resolve));
      await closeRedisClients();
      await disconnectDB();
    },
  };
}

if (require.main === module) {
  createServerInstance()
    .then(({ server }) => {
      const addr = server.address();
      console.log(
        `[ScholarHub] Server running on http://localhost:${addr.port} (${process.env.NODE_ENV || 'development'})`
      );
    })
    .catch((err) => {
      console.error('[ScholarHub] Startup failure:', err);
      process.exit(1);
    });
}

module.exports = {
  createApp,
  createServerInstance,
};
