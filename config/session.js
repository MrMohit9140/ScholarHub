const session = require('express-session');
const MongoStore = require('connect-mongo');

function createSessionMiddleware({ mongoUrl, clientPromise } = {}) {
  const isProduction = process.env.NODE_ENV === 'production';
  const secret = process.env.SESSION_SECRET || 'scholarhub-dev-fallback-secret-change-in-prod';

  if (isProduction && !process.env.SESSION_SECRET) {
    throw new Error('SESSION_SECRET must be set in production.');
  }

  const maxAge = Number(process.env.SESSION_MAX_AGE_MS) || 7 * 24 * 60 * 60 * 1000;

  const storeOptions = {
    collectionName: 'sessions',
    ttl: Math.floor(maxAge / 1000),
    autoRemove: 'native',
    touchAfter: 24 * 3600,
  };

  if (clientPromise) {
    storeOptions.clientPromise = clientPromise;
  } else if (mongoUrl) {
    storeOptions.mongoUrl = mongoUrl;
  }

  return session({
    name: 'scholarhub.sid',
    secret,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    store: MongoStore.create(storeOptions),
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProduction,
      maxAge,
    },
  });
}

module.exports = {
  createSessionMiddleware,
};
