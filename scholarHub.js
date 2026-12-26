const path = require("path");
const http = require("http");
const express = require("express");
const mongoose = require("mongoose");
const session = require("express-session");
const MongoStore = require("connect-mongo").default;
const ejsMate = require("ejs-mate");
const helmet = require("helmet");
const compression = require("compression");
const cron = require("node-cron");

const { env, validateEnv } = require("./config/env");
const logger = require("./config/logger");
const { attachLocals } = require("./middleware/auth");
const { ensureCsrfToken, verifyCsrf } = require("./middleware/csrf");
const { notFoundHandler, errorHandler } = require("./middleware/errorHandler");
const { initSocketIO } = require("./services/socketService");
const { seedInitialData } = require("./services/seedService");
const { runDiscoveryPipeline } = require("./services/discoveryService");
const { runDeadlineReminders } = require("./services/notificationService");

const homeRoutes = require("./routes/home");
const authRoutes = require("./routes/auth");
const dashboardRoutes = require("./routes/dashboard");
const studentRoutes = require("./routes/student");
const opportunityRoutes = require("./routes/opportunities");
const trackerRoutes = require("./routes/tracker");
const communityRoutes = require("./routes/community");
const chatRoutes = require("./routes/chat");
const notificationRoutes = require("./routes/notifications");
const adminRoutes = require("./routes/admin");

function createApp(options = {}) {
    const app = express();
    const mongoUri = options.mongoUri || env.MONGO_URI;
    const sessionSecret = options.sessionSecret || env.SESSION_SECRET || "scholarhub-dev-only-secret-change-me";
    const isProd = options.isProd !== undefined ? options.isProd : env.IS_PROD;

    if (env.TRUST_PROXY || isProd) {
        app.set("trust proxy", 1);
    }

    app.engine("ejs", ejsMate);
    app.set("view engine", "ejs");
    app.set("views", path.join(__dirname, "views"));
    app.disable("x-powered-by");

    // Security headers
    app.use(helmet({
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'self'"],
                scriptSrc: ["'self'", "'unsafe-inline'"],
                styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
                fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
                imgSrc: ["'self'", "data:", "https:"],
                connectSrc: ["'self'", "ws:", "wss:"],
                objectSrc: ["'none'"],
                frameAncestors: ["'none'"],
                baseUri: ["'self'"],
                formAction: ["'self'"]
            }
        },
        crossOriginEmbedderPolicy: false
    }));

    app.use(compression());
    app.use(express.urlencoded({ extended: true, limit: "1mb" }));
    app.use(express.json({ limit: "1mb" }));

    // Static assets (single mount with cache headers in production)
    app.use(express.static(path.join(__dirname, "public"), {
        maxAge: isProd ? "7d" : 0,
        etag: true
    }));

    // Session store
    const store = options.sessionStore || MongoStore.create({
        mongoUrl: mongoUri,
        collectionName: "sessions",
        ttl: 60 * 60 * 24 * 30,
        autoRemove: "native"
    });

    const sessionMiddleware = session({
        name: "scholarhub.sid",
        secret: sessionSecret,
        resave: false,
        saveUninitialized: false,
        store,
        cookie: {
            httpOnly: true,
            sameSite: "lax",
            secure: isProd,
            maxAge: 1000 * 60 * 60 * 24 * 30
        }
    });

    app.use(sessionMiddleware);
    app.use(ensureCsrfToken);
    app.use(attachLocals);

    // Basic CSRF verification for all state-changing routes (can be skipped in isolated unit tests only via explicit opt-out)
    if (!options.disableCsrf) {
        app.use(verifyCsrf);
    }

    // Mount modular routes
    app.use("/", homeRoutes);
    app.use("/", authRoutes);
    app.use("/", dashboardRoutes);
    app.use("/", studentRoutes);
    app.use("/", opportunityRoutes);
    app.use("/", trackerRoutes);
    app.use("/", communityRoutes);
    app.use("/", chatRoutes);
    app.use("/", notificationRoutes);
    app.use("/", adminRoutes);

    // 404 & centralized error handler
    app.use(notFoundHandler);
    app.use(errorHandler);

    return { app, sessionMiddleware, store };
}

function scheduleBackgroundJobs() {
    const jobs = [];
    if (env.DISCOVERY_ENABLED && cron.validate(env.DISCOVERY_CRON)) {
        const discoveryJob = cron.schedule(env.DISCOVERY_CRON, async () => {
            logger.info("Running scheduled opportunity discovery job");
            try {
                const summary = await runDiscoveryPipeline();
                logger.info("Scheduled discovery finished", {
                    sources: summary.sourcesProcessed,
                    expiredCount: summary.expiredCount
                });
            } catch (err) {
                logger.error("Scheduled discovery error", err);
            }
        });
        jobs.push(discoveryJob);
    }

    if (cron.validate(env.DEADLINE_REMINDER_CRON)) {
        const reminderJob = cron.schedule(env.DEADLINE_REMINDER_CRON, async () => {
            logger.info("Running scheduled deadline reminder job");
            const res = await runDeadlineReminders();
            logger.info("Deadline reminders processed", res);
        });
        jobs.push(reminderJob);
    }

    return jobs;
}

async function startServer() {
    const warnings = validateEnv();
    for (const w of warnings) logger.warn(w);

    if (!env.MONGO_URI) {
        throw new Error("MONGO_URI is required to start ScholarHub.");
    }

    mongoose.set("strictQuery", true);
    await mongoose.connect(env.MONGO_URI);
    logger.info("MongoDB connected successfully");

    // Seed curated verified opportunities & default discovery sources (idempotent)
    try {
        await seedInitialData();
    } catch (err) {
        logger.warn("Initial seed warning", { error: err.message });
    }

    const { app, sessionMiddleware } = createApp();
    const server = http.createServer(app);
    const io = initSocketIO(server, sessionMiddleware);
    const jobs = scheduleBackgroundJobs();

    await new Promise(resolve => server.listen(env.PORT, resolve));
    logger.info(`ScholarHub running at ${env.APP_URL}`, { port: env.PORT, env: env.NODE_ENV });

    const shutdown = async signal => {
        logger.info(`Received ${signal}, shutting down gracefully...`);
        jobs.forEach(j => j.stop());
        io.close();
        server.close(async () => {
            try {
                await mongoose.connection.close();
            } catch (_) {
                // ignore
            }
            logger.info("ScholarHub shutdown complete.");
            process.exit(0);
        });
        setTimeout(() => process.exit(1), 8000).unref();
    };

    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT", () => shutdown("SIGINT"));

    return { app, server, io };
}

if (require.main === module) {
    startServer().catch(err => {
        logger.error("Failed to start ScholarHub", err);
        process.exit(1);
    });
}

module.exports = { createApp, startServer };
